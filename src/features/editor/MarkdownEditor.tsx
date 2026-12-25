import type { CmdKey, Editor } from '@milkdown/kit/core';
import { editorViewCtx, parserCtx } from '@milkdown/kit/core';
import {
  createCodeBlockCommand,
  insertHrCommand,
  wrapInBlockquoteCommand,
  wrapInBulletListCommand,
  wrapInHeadingCommand,
  wrapInOrderedListCommand,
} from '@milkdown/kit/preset/commonmark';
import { insertTableCommand } from '@milkdown/kit/preset/gfm';
import type { Fragment, Node as ProseNode } from '@milkdown/kit/prose/model';
import { TextSelection } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { callCommand, replaceAll } from '@milkdown/kit/utils';
import { BookmarkPlus } from 'lucide-react';
import { Suspense, lazy, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../auth/AuthContext';
import { ItemEmbed } from '../../components/ItemEmbed';
import type { EmbedSource } from '../../components/ItemEmbed';
import { useToast } from '../../context/ToastContext';
import { batchMediaUrls, mediaSrc } from '../../data/media';
import { dataStore } from '../../data/store';
import { compressImage } from '../../utils/imageCompress';
import { useDialog } from '../../hooks/useDialog';
import { useInternalLinkResolver } from '../../hooks/useInternalLinkResolver';
import type { InternalLinkResolver } from '../../hooks/useInternalLinkResolver';
import type { ItemBlock, ItemBlockKind } from '../../utils/itemBlock';
import { SNIPPET_LANGUAGES, normalizeSnippetLanguage } from '../../utils/snippetLanguages';
import { NoteInsertImageModal } from '../notes/NoteInsertImageModal';
import { createEmbeddedItem } from './createItem';
import { ItemPickerModal, PageTitleModal } from './EditorModals';
import type { PickerItem } from './EditorModals';
import styles from './MarkdownEditor.module.css';
import { createEditor, itemBlockType, keepsStructure } from './milkdownSetup';
import type { PortalHost, SlashState } from './milkdownSetup';
import { setNotes } from './notesPlugin';
import type { NoteAnnotations } from './notesPlugin';

const WhiteboardPage = lazy(() => import('../whiteboards/WhiteboardPage').then((m) => ({ default: m.WhiteboardPage })));

export interface MarkdownEditorHandle {
  /** Replaces the whole document as one undoable step; false (and nothing changes) if the editor can't keep it. */
  replaceAll(markdown: string): boolean;
}

export interface MarkdownEditorProps {
  /** Read on mount only; remount (React key) to load other content. */
  value: string;
  onChange: (markdown: string) => void;
  /** The editor would change this content's structure: the caller should show raw Markdown instead. */
  onUnsupported?: () => void;
  ariaLabel: string;
  placeholder?: string;
  /** Enables /page (new private page in this topic). */
  topicId?: string;
  onSaveAsSnippet?: (code: string, language: string) => void;
  /** Inline note highlights and their events (the Owner's page only). */
  annotations?: NoteAnnotations;
  ref?: Ref<MarkdownEditorHandle>;
}

interface PortalEntry {
  dom: HTMLElement;
  node: ProseNode;
  getPos: () => number | undefined;
}

type Modal = { type: 'image' | 'page'; pos: number } | { type: 'pick'; kind: ItemBlockKind; pos: number };

interface SlashCommand {
  id: string;
  label: string;
  keywords: string;
  run: (editor: Editor, pos: number) => Modal | void;
}

const call = <T,>(editor: Editor, key: CmdKey<T>, payload?: T) => editor.action(callCommand(key, payload));

function view(editor: Editor): EditorView {
  return editor.action((ctx) => ctx.get(editorViewCtx));
}

/** Puts block content where the "/" was (in place of an empty paragraph, else after it) and the cursor after it. */
function insertBlocks(editor: Editor, pos: number, content: ProseNode | Fragment) {
  const v = view(editor);
  const $pos = v.state.doc.resolve(Math.min(pos, v.state.doc.content.size));
  const empty = $pos.parent.type.name === 'paragraph' && $pos.parent.content.size === 0 && $pos.depth > 0;
  const start = $pos.depth > 0 ? (empty ? $pos.before() : $pos.after()) : pos;
  const tr = empty ? v.state.tr.replaceWith(start, $pos.after(), content) : v.state.tr.insert(start, content);
  const end = start + ('nodeSize' in content ? content.nodeSize : content.size);
  if (!tr.doc.resolve(end).nodeAfter?.isTextblock) {
    tr.insert(end, v.state.schema.nodes.paragraph.create());
  }
  v.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView());
  v.focus();
}

function parseMarkdown(editor: Editor, markdown: string): ProseNode | null {
  return editor.action((ctx) => ctx.get(parserCtx)(markdown)) ?? null;
}

function insertCallout(editor: Editor, label: string) {
  call(editor, wrapInBlockquoteCommand.key);
  const v = view(editor);
  const strong = v.state.schema.marks.strong.create();
  const { from } = v.state.selection;
  v.dispatch(v.state.tr.insert(from, v.state.schema.text(label, [strong])).insertText(' ').setStoredMarks([]));
}

function insertChecklist(editor: Editor) {
  call(editor, wrapInBulletListCommand.key);
  const v = view(editor);
  const { $from } = v.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === 'list_item') {
      v.dispatch(v.state.tr.setNodeMarkup($from.before(depth), undefined, { ...node.attrs, checked: false }));
      return;
    }
  }
}

function slashCommands(topicId: string | undefined): SlashCommand[] {
  return [
    { id: 'h1', label: 'Heading 1', keywords: 'title h1', run: (e) => void call(e, wrapInHeadingCommand.key, 1) },
    { id: 'h2', label: 'Heading 2', keywords: 'h2 section', run: (e) => void call(e, wrapInHeadingCommand.key, 2) },
    { id: 'h3', label: 'Heading 3', keywords: 'h3 subsection', run: (e) => void call(e, wrapInHeadingCommand.key, 3) },
    { id: 'bullet', label: 'Bulleted list', keywords: 'ul unordered', run: (e) => void call(e, wrapInBulletListCommand.key) },
    { id: 'numbered', label: 'Numbered list', keywords: 'ol ordered', run: (e) => void call(e, wrapInOrderedListCommand.key) },
    { id: 'checklist', label: 'Checklist', keywords: 'todo task checkbox', run: (e) => insertChecklist(e) },
    { id: 'code', label: 'Code block', keywords: 'fence snippet bash', run: (e) => void call(e, createCodeBlockCommand.key) },
    { id: 'table', label: 'Table', keywords: 'grid', run: (e) => void call(e, insertTableCommand.key, { row: 3, col: 3 }) },
    { id: 'tip', label: 'Tip callout', keywords: 'callout note', run: (e) => insertCallout(e, 'Tip:') },
    { id: 'warning', label: 'Warning callout', keywords: 'callout caution', run: (e) => insertCallout(e, 'Warning:') },
    { id: 'analogy', label: 'Splunk analogy callout', keywords: 'callout', run: (e) => insertCallout(e, 'Splunk analogy:') },
    { id: 'divider', label: 'Divider', keywords: 'hr rule line', run: (e) => void call(e, insertHrCommand.key) },
    { id: 'image', label: 'Image', keywords: 'picture img upload photo screenshot url', run: (_e, pos) => ({ type: 'image', pos }) },
    ...(topicId ? [{ id: 'page', label: 'Page', keywords: 'new subpage link', run: (_e: Editor, pos: number) => ({ type: 'page' as const, pos }) }] : []),
    { id: 'snippet', label: 'Snippet', keywords: 'embed code', run: (_e, pos) => ({ type: 'pick', kind: 'snippet', pos }) },
    { id: 'whiteboard', label: 'Whiteboard', keywords: 'board embed drawing', run: (_e, pos) => ({ type: 'pick', kind: 'whiteboard', pos }) },
  ];
}

/** Commands whose label starts with the query first, then label matches, then keyword matches. */
function filterCommands(commands: SlashCommand[], query: string) {
  const rank = (command: SlashCommand) => {
    const label = command.label.toLowerCase();
    return label.startsWith(query) ? 0 : label.includes(query) ? 1 : command.keywords.includes(query) ? 2 : 3;
  };
  return commands.filter((command) => rank(command) < 3).sort((a, b) => rank(a) - rank(b));
}

export default function MarkdownEditor({
  value,
  onChange,
  onUnsupported,
  ariaLabel,
  placeholder = 'Type "/" for blocks, or write Markdown shortcuts like ## and - [ ]',
  topicId,
  onSaveAsSnippet,
  annotations,
  ref,
}: MarkdownEditorProps) {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const resolve = useInternalLinkResolver(effectiveViewer);
  const rootRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const [portals, setPortals] = useState<Map<number, PortalEntry>>(() => new Map());
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [active, setActive] = useState(0);
  const [modal, setModal] = useState<Modal | null>(null);
  const [pickItems, setPickItems] = useState<PickerItem[] | null>(null);
  /** A board just created from the picker, open full-screen for drawing. */
  const [drawing, setDrawing] = useState<string | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  useDialog(drawing !== null, overlayRef);
  const dismissedAt = useRef<number | null>(null);

  const commands = useMemo(() => slashCommands(topicId), [topicId]);
  const matches = slash ? filterCommands(commands, slash.query) : [];
  const menuOpen = matches.length > 0;

  const mediaUrl = useMemo(() => batchMediaUrls((names) => dataStore.getMediaUrls(effectiveViewer, names)), [effectiveViewer]);

  /** Compresses and stores the image, then inserts `![alt](media:<name>)` at `pos`. */
  const uploadImage = async (file: File, alt: string, pos: number) => {
    const name = await dataStore.uploadMedia(effectiveViewer, await compressImage(file));
    insertMarkdownAt(pos, `![${alt || 'Image'}](${mediaSrc(name)})`, false);
  };

  // shortcut: pasted/dropped images go where the caret or drop point was when they arrived; text typed
  // meanwhile can shift that spot. Track the position through transactions if that matters.
  const uploadDropped = async (files: File[], pos: number) => {
    for (const file of files) {
      showToast('Uploading image…', 'info');
      try {
        await uploadImage(file, file.name.replace(/\.[^.]*$/, '').replace(/[[\]\\]/g, '').trim() || 'Image', pos);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'The image could not be uploaded.', 'error');
      }
    }
  };

  // Latest values for the editor's callbacks, which are bound once per editor.
  const latest = useRef({ onChange, onSaveAsSnippet, matches, active, slash, annotations, mediaUrl, uploadDropped });
  latest.current = { onChange, onSaveAsSnippet, matches, active, slash, annotations, mediaUrl, uploadDropped };

  const source = useMemo<EmbedSource>(
    () => ({
      live: true,
      snippet: (id) => dataStore.getSnippet(effectiveViewer, id),
      board: (id) => dataStore.getWhiteboard(effectiveViewer, id),
    }),
    [effectiveViewer],
  );

  const runCommand = (command: SlashCommand) => {
    const editor = editorRef.current;
    const range = latest.current.slash;
    if (!editor || !range) {
      return;
    }
    const v = view(editor);
    v.dispatch(v.state.tr.delete(range.from, range.to));
    setSlash(null);
    const next = command.run(editor, range.from);
    if (next) {
      setModal(next);
    }
  };
  const runCommandRef = useRef(runCommand);
  runCommandRef.current = runCommand;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }
    let cancelled = false;
    let created: Editor | null = null;
    const host: PortalHost = {
      show: (key, dom, node, getPos) => setPortals((current) => new Map(current).set(key, { dom, node, getPos })),
      hide: (key) =>
        setPortals((current) => {
          const next = new Map(current);
          next.delete(key);
          return next;
        }),
    };

    createEditor({
      root,
      value,
      ariaLabel,
      placeholder,
      portals: host,
      onChange: (markdown) => latest.current.onChange(markdown),
      annotations: () => latest.current.annotations,
      mediaUrl: (name) => latest.current.mediaUrl(name),
      onImageFiles: (files, pos) => void latest.current.uploadDropped(files, pos),
      onSlash: (state) => {
        if (state && dismissedAt.current === state.from) {
          return;
        }
        dismissedAt.current = null;
        setSlash(state);
      },
      onSlashKey: (event) => {
        const { matches: open, active: index } = latest.current;
        if (open.length === 0) {
          return false;
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          const step = event.key === 'ArrowDown' ? 1 : -1;
          setActive((index + step + open.length) % open.length);
          return true;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          runCommandRef.current(open[index] ?? open[0]);
          return true;
        }
        if (event.key === 'Escape') {
          dismissedAt.current = latest.current.slash?.from ?? null;
          setSlash(null);
          return true;
        }
        return false;
      },
    })
      .then((editor) => {
        if (cancelled) {
          void editor.destroy();
          return;
        }
        created = editor;
        editorRef.current = editor;
        if (onUnsupported && !keepsStructure(editor, value)) {
          onUnsupported();
        }
      })
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'The editor could not start.', 'error');
        onUnsupported?.();
      });

    return () => {
      cancelled = true;
      editorRef.current = null;
      void created?.destroy();
    };
    // The editor reads `value` once; callers remount it to load other content.
  }, []);

  useEffect(() => setActive(0), [slash?.query]);

  // New, edited or re-anchored notes: re-match the highlights (the document is untouched).
  const notesKeyValue = JSON.stringify(annotations?.notes ?? []);
  useEffect(() => {
    if (editorRef.current) {
      setNotes(view(editorRef.current), annotations?.notes ?? []);
    }
  }, [notesKeyValue]);

  useImperativeHandle(ref, () => ({
    replaceAll: (markdown) => {
      const editor = editorRef.current;
      if (!editor || !keepsStructure(editor, markdown)) {
        return false;
      }
      editor.action(replaceAll(markdown));
      return true;
    },
  }));

  const closeModal = () => {
    setModal(null);
    setPickItems(null);
  };

  useEffect(() => {
    if (modal?.type !== 'pick') {
      return;
    }
    const load = modal.kind === 'snippet' ? dataStore.getSnippets(effectiveViewer) : dataStore.getWhiteboards(effectiveViewer);
    load.then(setPickItems).catch((err: unknown) => {
      showToast(err instanceof Error ? err.message : 'Could not load items.', 'error');
      closeModal();
    });
  }, [modal, effectiveViewer, showToast]);

  const insertMarkdownAt = (pos: number, markdown: string, inline: boolean) => {
    const editor = editorRef.current;
    const doc = editor && parseMarkdown(editor, markdown);
    if (!editor || !doc) {
      return;
    }
    if (inline && doc.firstChild) {
      const v = view(editor);
      v.dispatch(v.state.tr.insert(Math.min(pos, v.state.doc.content.size), doc.firstChild.content).scrollIntoView());
      v.focus();
    } else {
      insertBlocks(editor, pos, doc.content);
    }
  };

  const createPage = async (pos: number, title: string) => {
    if (!topicId) {
      return;
    }
    try {
      const page = await dataStore.createPage(effectiveViewer, { topicId, title });
      insertMarkdownAt(pos, `[${title.replace(/[[\]\\]/g, '')}](/topics/${topicId}/${page.id})`, true);
      showToast('Created a private page.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create the page.', 'error');
    }
  };

  const insertItemBlock = (pos: number, block: ItemBlock) => {
    const editor = editorRef.current;
    if (editor) {
      insertBlocks(editor, pos, editor.action(itemBlockType).create(block));
    }
  };

  const menuId = useId();
  const activeId = menuOpen ? `${menuId}-${matches[active]?.id}` : null;

  useEffect(() => {
    if (activeId) {
      document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeId]);

  // Screen readers follow the highlighted command while focus stays in the editor.
  useEffect(() => {
    const dom = editorRef.current && view(editorRef.current).dom;
    if (!dom) {
      return;
    }
    if (activeId) {
      dom.setAttribute('aria-controls', menuId);
      dom.setAttribute('aria-activedescendant', activeId);
    } else {
      dom.removeAttribute('aria-controls');
      dom.removeAttribute('aria-activedescendant');
    }
  }, [activeId, menuId]);
  const menuBelow = slash ? slash.bottom + 320 < window.innerHeight : true;

  return (
    <div className={styles.shell}>
      <div ref={rootRef} className={styles.root} />

      {menuOpen && slash
        ? createPortal(
            <ul
              id={menuId}
              role="listbox"
              aria-label="Insert block"
              className={styles.slashMenu}
              style={menuBelow ? { left: slash.left, top: slash.bottom + 4 } : { left: slash.left, bottom: window.innerHeight - slash.top + 4 }}
            >
              {matches.map((command, index) => (
                <li
                  key={command.id}
                  id={`${menuId}-${command.id}`}
                  role="option"
                  aria-selected={index === active}
                  className={`${styles.slashItem} ${index === active ? styles.slashActive : ''}`}
                  // Keep focus (and the selection) in the editor.
                  onMouseDown={(event) => {
                    event.preventDefault();
                    runCommand(command);
                  }}
                  onMouseEnter={() => setActive(index)}
                >
                  {command.label}
                </li>
              ))}
            </ul>,
            document.body,
          )
        : null}

      {[...portals].map(([key, entry]) =>
        createPortal(
          entry.node.type.name === 'itemBlock' ? (
            <ItemBlockView entry={entry} editorRef={editorRef} resolve={resolve} source={source} />
          ) : (
            <CodeBlockHeader entry={entry} editorRef={editorRef} onSaveAsSnippet={onSaveAsSnippet} />
          ),
          entry.dom,
          String(key),
        ),
      )}

      <NoteInsertImageModal
        open={modal?.type === 'image'}
        onClose={closeModal}
        onInsert={(markdown) => modal && insertMarkdownAt(modal.pos, markdown, false)}
        onUpload={async (file, alt) => {
          if (modal) {
            await uploadImage(file, alt, modal.pos);
          }
        }}
      />
      <PageTitleModal
        open={modal?.type === 'page'}
        onClose={closeModal}
        onSubmit={(title) => modal && void createPage(modal.pos, title)}
      />
      <ItemPickerModal
        kind={modal?.type === 'pick' ? modal.kind : null}
        items={pickItems}
        onClose={closeModal}
        onSelect={(item) => {
          if (modal?.type === 'pick') {
            insertItemBlock(modal.pos, { kind: modal.kind, id: item.id, mode: 'embed' });
          }
        }}
        onCreate={async (input) => {
          if (modal?.type !== 'pick') {
            return;
          }
          try {
            const block = await createEmbeddedItem(dataStore, effectiveViewer, input, topicId);
            insertItemBlock(modal.pos, block);
            if (block.kind === 'whiteboard') {
              setDrawing(block.id);
            } else {
              showToast('Created a private snippet.', 'success');
            }
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Could not create it.', 'error');
            throw err;
          }
        }}
        inTopic={!!topicId}
      />

      {drawing
        ? createPortal(
            <div ref={overlayRef} className={styles.boardOverlay} role="dialog" aria-modal="true" tabIndex={-1} aria-label="Draw on the new whiteboard">
              <Suspense fallback={<p role="status">Loading whiteboard…</p>}>
                <WhiteboardPage
                  boardId={drawing}
                  onClose={() => {
                    setDrawing(null);
                    if (editorRef.current) {
                      view(editorRef.current).focus();
                    }
                  }}
                />
              </Suspense>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

interface NodeViewProps {
  entry: PortalEntry;
  editorRef: { current: Editor | null };
}

function setAttrs(editorRef: NodeViewProps['editorRef'], entry: PortalEntry, attrs: Record<string, unknown>) {
  const pos = entry.getPos();
  const editor = editorRef.current;
  if (editor && pos !== undefined) {
    const v = view(editor);
    v.dispatch(v.state.tr.setNodeMarkup(pos, undefined, { ...entry.node.attrs, ...attrs }));
  }
}

function ItemBlockView({ entry, editorRef, resolve, source }: NodeViewProps & { resolve: InternalLinkResolver; source: EmbedSource }) {
  const block = entry.node.attrs as ItemBlock;
  const next = block.mode === 'embed' ? 'link' : 'embed';
  return (
    <div className={styles.itemBlock}>
      <ItemEmbed block={block} resolve={resolve} source={source} />
      <button type="button" className={styles.blockAction} onClick={() => setAttrs(editorRef, entry, { mode: next })}>
        {next === 'link' ? 'Show as link' : 'Show as embed'}
      </button>
    </div>
  );
}

function CodeBlockHeader({ entry, editorRef, onSaveAsSnippet }: NodeViewProps & { onSaveAsSnippet?: (code: string, language: string) => void }) {
  const language = String(entry.node.attrs.language ?? '');
  const known = SNIPPET_LANGUAGES.some((option) => option.value === language);
  return (
    <>
      <select
        className={styles.languageSelect}
        aria-label="Code block language"
        value={language}
        onChange={(event) => setAttrs(editorRef, entry, { language: event.target.value })}
      >
        <option value="">Plain text</option>
        {!known && language ? <option value={language}>{language}</option> : null}
        {SNIPPET_LANGUAGES.filter((option) => option.value !== 'plaintext').map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {onSaveAsSnippet ? (
        <button
          type="button"
          className={styles.blockAction}
          onClick={() => onSaveAsSnippet(entry.node.textContent, normalizeSnippetLanguage(language || 'plaintext'))}
        >
          <BookmarkPlus size={13} aria-hidden="true" />
          <span>Save as snippet</span>
        </button>
      ) : null}
    </>
  );
}
