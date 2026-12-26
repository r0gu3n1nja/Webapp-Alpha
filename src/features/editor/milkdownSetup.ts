import { Editor, defaultValueCtx, editorViewOptionsCtx, parserCtx, remarkCtx, remarkStringifyOptionsCtx, rootCtx, serializerCtx } from '@milkdown/kit/core';
import type { Ctx } from '@milkdown/kit/ctx';
import { block, BlockProvider } from '@milkdown/kit/plugin/block';
import { history } from '@milkdown/kit/plugin/history';
import { codeBlockSchema, commonmark, imageSchema } from '@milkdown/kit/preset/commonmark';
import { gfm } from '@milkdown/kit/preset/gfm';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import type { EditorState } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import type { EditorView, NodeView } from '@milkdown/kit/prose/view';
import { $nodeSchema, $prose, $remark, $view, getMarkdown } from '@milkdown/kit/utils';
import type { Link, Nodes, Paragraph, Parent } from 'mdast';
import { readMediaSrc } from '../../data/media';
import { itemBlockHref, readItemBlock } from '../../utils/itemBlock';
import { brToBreak } from '../../utils/markdownBreaks';
import type { ItemBlock } from '../../utils/itemBlock';
import { markdownStyle } from './markdownStyle';
import { notesPlugin } from './notesPlugin';
import type { NoteAnnotations } from './notesPlugin';
import styles from './MarkdownEditor.module.css';

/** A node view's React content, rendered by MarkdownEditor through a portal into `dom`. */
export interface PortalHost {
  show(key: number, dom: HTMLElement, node: ProseNode, getPos: () => number | undefined): void;
  hide(key: number): void;
}

export interface SlashState {
  query: string;
  /** Document range of the typed "/query". */
  from: number;
  to: number;
  left: number;
  top: number;
  bottom: number;
}

export interface EditorSetup {
  root: HTMLElement;
  value: string;
  ariaLabel: string;
  placeholder: string;
  portals: PortalHost;
  onChange: (markdown: string) => void;
  onSlash: (state: SlashState | null) => void;
  /** Keys typed while the slash menu is open; return true to keep them from the editor. */
  onSlashKey: (event: KeyboardEvent) => boolean;
  /** Inline note highlights (the Owner's page only); read on every event, so it may change. */
  annotations?: () => NoteAnnotations | undefined;
  /** A displayable URL for a stored image (`media:<name>`), or undefined if it can't be shown. */
  mediaUrl?: (name: string) => Promise<string | undefined>;
  /** Image files pasted or dropped at `pos`; the editor inserts nothing itself. */
  onImageFiles?: (files: File[], pos: number) => void;
}

// ---------- Snippet/board blocks ----------

function paragraphItemBlock(node: Paragraph): ItemBlock | null {
  const [link] = node.children;
  if (node.children.length !== 1 || link.type !== 'link' || link.children.length !== 1) {
    return null;
  }
  const [text] = link.children;
  return text.type === 'text' ? readItemBlock(link.url, link.title, text.value) : null;
}

function liftItemBlocks(parent: Parent) {
  parent.children.forEach((child: Nodes, index) => {
    if (child.type === 'paragraph') {
      const item = paragraphItemBlock(child);
      if (item) {
        parent.children[index] = { type: 'itemBlock', ...item } as unknown as Parent['children'][number];
      }
    } else if ('children' in child) {
      liftItemBlocks(child);
    }
  });
}

const remarkItemBlock = $remark('remarkItemBlock', () => () => (tree) => liftItemBlocks(tree as Parent));

// Runs after commonmark's empty-line plugin has taken the lone `<br />` placeholders; inline ones become hard breaks.
const remarkBreaks = $remark('remarkBrToBreak', () => () => (tree) => brToBreak(tree as Nodes, { tables: false }));

const itemBlockSchema = $nodeSchema('itemBlock', () => ({
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  attrs: { kind: { default: 'snippet' }, id: { default: '' }, mode: { default: 'embed' } },
  parseDOM: [
    {
      tag: 'div[data-item-block]',
      getAttrs: (dom) => {
        const data = (dom as HTMLElement).dataset;
        return { kind: data.kind, id: data.id, mode: data.mode };
      },
    },
  ],
  toDOM: (node) => ['div', { 'data-item-block': '', 'data-kind': node.attrs.kind, 'data-id': node.attrs.id, 'data-mode': node.attrs.mode }],
  parseMarkdown: {
    match: (node) => node.type === 'itemBlock',
    runner: (state, node, type) => {
      const { kind, id, mode } = node as unknown as ItemBlock;
      state.addNode(type, { kind, id, mode });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === 'itemBlock',
    runner: (state, node) => {
      const item = node.attrs as ItemBlock;
      const link: Link = { type: 'link', url: itemBlockHref(item), title: item.mode, children: [{ type: 'text', value: item.kind }] };
      state.addNode('paragraph', [link as never]);
    },
  },
}));

export const itemBlockType = (ctx: Ctx) => itemBlockSchema.type(ctx);

// ---------- Node views rendered by React portals ----------

let portalKeys = 0;

function portalView(portals: PortalHost, build: (dom: HTMLElement) => { contentDOM?: HTMLElement; host: HTMLElement }) {
  return (node: ProseNode, _view: EditorView, getPos: () => number | undefined): NodeView => {
    const key = ++portalKeys;
    const dom = document.createElement('div');
    const { contentDOM, host } = build(dom);
    portals.show(key, host, node, getPos);
    return {
      dom,
      contentDOM,
      update: (next) => {
        if (next.type !== node.type) {
          return false;
        }
        node = next;
        portals.show(key, host, next, getPos);
        return true;
      },
      destroy: () => portals.hide(key),
      // The React part handles its own events; text edits only happen in contentDOM.
      stopEvent: (event) => !contentDOM || !contentDOM.contains(event.target as globalThis.Node),
      ignoreMutation: (mutation) => !contentDOM || !contentDOM.contains(mutation.target),
    };
  };
}

const itemBlockView = (portals: PortalHost) =>
  $view(itemBlockSchema.node, () =>
    portalView(portals, (dom) => {
      dom.dataset.itemBlock = '';
      dom.contentEditable = 'false';
      return { host: dom };
    }),
  );

const codeBlockView = (portals: PortalHost) =>
  $view(codeBlockSchema.node, () =>
    portalView(portals, (dom) => {
      dom.className = styles.codeBlock;
      const header = document.createElement('div');
      header.contentEditable = 'false';
      header.className = styles.codeHeader;
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      pre.append(code);
      dom.append(header, pre);
      return { host: header, contentDOM: code };
    }),
  );

// Stored images (`media:<name>`) load through a signed or data URL; other images keep their src.
const imageView = (mediaUrl: EditorSetup['mediaUrl']) =>
  $view(imageSchema.node, () => (initial: ProseNode): NodeView => {
    let node = initial;
    const img = document.createElement('img');
    const render = () => {
      const { src, alt, title } = node.attrs as { src: string; alt: string; title: string };
      img.alt = alt;
      img.title = title;
      const name = readMediaSrc(src);
      if (!name) {
        img.src = src;
        return;
      }
      img.removeAttribute('src');
      img.dataset.media = name;
      void mediaUrl?.(name).then((url) => {
        if (img.dataset.media !== name) {
          return; // replaced meanwhile
        }
        if (url) {
          img.src = url;
        } else {
          img.alt = `${alt || 'Image'} (unavailable)`;
        }
      });
    };
    render();
    return {
      dom: img,
      update: (next) => {
        if (next.type !== node.type) {
          return false;
        }
        if (next.attrs.src !== node.attrs.src || next.attrs.alt !== node.attrs.alt || next.attrs.title !== node.attrs.title) {
          node = next;
          render();
        }
        node = next;
        return true;
      },
    };
  });

const imageFiles = (list: FileList | undefined | null) => [...(list ?? [])].filter((file) => file.type.startsWith('image/'));

// ---------- Slash menu, placeholder, callouts, task toggles ----------

const SLASH = /(?:^|\s)\/([a-z0-9]*)$/i;

function slashState(view: EditorView): SlashState | null {
  const { selection } = view.state;
  const { $from } = selection;
  if (!selection.empty || !view.hasFocus() || $from.parent.type.name !== 'paragraph') {
    return null;
  }
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼');
  const match = SLASH.exec(before);
  if (!match) {
    return null;
  }
  const from = $from.pos - match[1].length - 1;
  const coords = view.coordsAtPos(from);
  return { query: match[1].toLowerCase(), from, to: $from.pos, left: coords.left, top: coords.top, bottom: coords.bottom };
}

const CALLOUTS: Record<string, string> = { 'tip:': styles.calloutTip, 'warning:': styles.calloutWarning, 'splunk analogy:': styles.calloutAnalogy };

/** Same rule as MarkdownRenderer: a blockquote whose first paragraph starts with **Tip:** etc. */
function calloutClass(quote: ProseNode): string | undefined {
  const lead = quote.firstChild?.firstChild;
  if (!lead?.isText || !lead.marks.some((mark) => mark.type.name === 'strong')) {
    return undefined;
  }
  return CALLOUTS[(lead.text ?? '').trim().toLowerCase()];
}

function decorations(state: EditorState, placeholder: string): DecorationSet {
  const decos: Decoration[] = [];
  const { doc } = state;
  const first = doc.firstChild;
  if (doc.childCount === 1 && first?.isTextblock && first.content.size === 0) {
    decos.push(Decoration.node(0, first.nodeSize, { class: styles.empty, 'data-placeholder': placeholder }));
  }
  doc.descendants((node, pos) => {
    if (node.type.name === 'blockquote') {
      const className = calloutClass(node);
      if (className) {
        decos.push(Decoration.node(pos, pos + node.nodeSize, { class: className }));
      }
    }
    return !node.isTextblock;
  });
  return DecorationSet.create(doc, decos);
}

function toggleTask(view: EditorView, pos: number, node: ProseNode) {
  view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked: !node.attrs.checked }));
  return true;
}

function taskAtSelection(state: EditorState): { pos: number; node: ProseNode } | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === 'list_item' && node.attrs.checked != null) {
      return { pos: $from.before(depth), node };
    }
  }
  return null;
}

function editingPlugin(setup: EditorSetup) {
  return $prose(
    (ctx) =>
      new Plugin({
        key: new PluginKey('learningHubEditing'),
        view: () => ({
          update: (view, prev) => {
            setup.onSlash(slashState(view));
            if (!prev.doc.eq(view.state.doc)) {
              setup.onChange(getMarkdown()(ctx));
            }
          },
        }),
        props: {
          decorations: (state) => decorations(state, setup.placeholder),
          handleKeyDown: (view, event) => {
            if (setup.onSlashKey(event)) {
              return true;
            }
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              const task = taskAtSelection(view.state);
              return task ? toggleTask(view, task.pos, task.node) : false;
            }
            return false;
          },
          // Pasted or dropped image files go to the host (compress + upload); text pastes are untouched.
          handlePaste: (view, event) => {
            const files = imageFiles(event.clipboardData?.files);
            if (files.length === 0 || !setup.onImageFiles) {
              return false;
            }
            setup.onImageFiles(files, view.state.selection.from);
            return true;
          },
          handleDrop: (view, event) => {
            const files = imageFiles(event.dataTransfer?.files);
            if (files.length === 0 || !setup.onImageFiles) {
              return false;
            }
            event.preventDefault();
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
            setup.onImageFiles(files, at?.pos ?? view.state.selection.from);
            return true;
          },
          handleDOMEvents: {
            blur: () => {
              setup.onSlash(null);
              return false;
            },
          },
          // The checkbox is the list item's ::before box, so a click on it lands on the <li> itself.
          handleClickOn: (view, _pos, node, nodePos, event, direct) =>
            direct && node.type.name === 'list_item' && node.attrs.checked != null && event.target === view.nodeDOM(nodePos)
              ? toggleTask(view, nodePos, node)
              : false,
        },
      }),
  );
}

// ---------- Markdown out, fidelity check ----------

function stripPositions(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripPositions);
  }
  if (value && typeof value === 'object') {
    const { position: _position, ...rest } = value as Record<string, unknown>;
    return Object.fromEntries(Object.entries(rest).map(([key, inner]) => [key, stripPositions(inner)]));
  }
  return value;
}

/** True when the editor would write `markdown` back with the same structure (mdast). */
export function keepsStructure(editor: Editor, markdown: string): boolean {
  return editor.action((ctx) => {
    const remark = ctx.get(remarkCtx);
    const tree = (text: string) => {
      const parsed = remark.parse(text);
      brToBreak(parsed, { tables: false }); // stored `<br>` is written back as backslash-newline on purpose
      return JSON.stringify(stripPositions(parsed));
    };
    return tree(markdown) === tree(ctx.get(serializerCtx)(ctx.get(parserCtx)(markdown)));
  });
}

/** Keeps the caret clear of the pinned top bar (68px, --topbar-height) when the page scrolls to it. */
const CARET_MARGIN = { top: 76, right: 5, bottom: 5, left: 5 };

export function createEditor(setup: EditorSetup): Promise<Editor> {
  return Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, setup.root);
      ctx.set(defaultValueCtx, setup.value);
      ctx.update(remarkStringifyOptionsCtx, (options) => ({ ...options, ...markdownStyle, handlers: { ...options.handlers, ...markdownStyle.handlers } }));
      ctx.update(editorViewOptionsCtx, (options) => ({
        ...options,
        scrollMargin: CARET_MARGIN,
        scrollThreshold: CARET_MARGIN,
        attributes: { class: styles.prose, role: 'textbox', 'aria-multiline': 'true', 'aria-label': setup.ariaLabel, spellcheck: 'true' },
      }));
      ctx.set(block.key, {
        view: () => {
          // Plain DOM: BlockProvider moves this element around, so React must not own it.
          const handle = document.createElement('div');
          handle.className = styles.dragHandle;
          handle.textContent = '⠿';
          handle.title = 'Drag to move';
          handle.setAttribute('aria-hidden', 'true');
          const provider = new BlockProvider({ ctx, content: handle });
          return { update: () => provider.update(), destroy: () => provider.destroy() };
        },
      });
    })
    .use(commonmark)
    .use(gfm)
    .use(history)
    .use(block)
    .use(remarkItemBlock)
    .use(remarkBreaks)
    .use(itemBlockSchema)
    .use(itemBlockView(setup.portals))
    .use(codeBlockView(setup.portals))
    .use(imageView(setup.mediaUrl))
    .use(editingPlugin(setup))
    .use($prose(() => notesPlugin(setup.annotations ?? (() => undefined), styles.noteMark)))
    .create();
}
