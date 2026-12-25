import { MessageSquarePlus } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import type { Note, NoteAnchor } from '../../types/models';
import type { AnchoredNote, NoteAnnotations, NoteAnnotationsHandle, PopoverPoint, SelectionAnchor } from '../editor/notesPlugin';
import styles from './InlineNotes.module.css';

export const ADD_NOTE_SHORTCUT =
  typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform) ? '⌘⌥M' : 'Ctrl+Alt+M';

const HOVER_OPEN_MS = 200;
const TOO_LONG = 'Select up to 1000 characters for a note.';

/** Title for a note made from a few words of text: its first line, else a fallback. */
export function noteTitleFrom(content: string, fallback: string) {
  return content.trim().split('\n')[0].replace(/^#+\s*/, '').slice(0, 60) || fallback;
}

type Popover =
  | { mode: 'add'; anchor: Exclude<SelectionAnchor, null>; at: PopoverPoint }
  | { mode: 'edit'; noteId: string; at: PopoverPoint };

interface UseInlineNotesInput {
  topicId: string;
  pageId: string;
  pageTitle: string;
  notes: Note[];
}

export interface InlineNotes {
  /** For the page editor (MarkdownField → MarkdownEditor). */
  annotations: NoteAnnotations;
  /** Bubble, hover card and popover; render once on the page. */
  layer: ReactNode;
  /** Ids of notes whose quote is in the page now; null while the editor isn't showing (raw Markdown). */
  matched: Set<string> | null;
  /** Selects the note's quote in the page; false when it isn't there. */
  reveal(noteId: string): boolean;
  /** Re-anchors a note to the current selection in the page. */
  attachToSelection(noteId: string): Promise<void>;
  /** Opens the edit popover for a note next to `at`. */
  edit(noteId: string, at: PopoverPoint): void;
}

/** Inline notes on the Owner's page: the state behind highlights, the popover and the drawer. */
export function useInlineNotes({ topicId, pageId, pageTitle, notes }: UseInlineNotesInput): InlineNotes {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const [matchedIds, setMatchedIds] = useState<string[] | null>(null);
  const [selection, setSelection] = useState<{ anchor: Exclude<SelectionAnchor, null>; at: PopoverPoint } | null>(null);
  const [hover, setHover] = useState<{ noteId: string; at: PopoverPoint } | null>(null);
  const [popover, setPopover] = useState<Popover | null>(null);
  const handleRef = useRef<NoteAnnotationsHandle | null>(null);
  const hoverTimer = useRef<number | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const openPopover = (next: Popover) => {
    const active = document.activeElement;
    returnFocus.current = active instanceof HTMLElement && !active.closest('.ProseMirror') ? active : null;
    setHover(null);
    setPopover(next);
  };

  const anchored = useMemo<AnchoredNote[]>(
    () => notes.flatMap((note) => (note.anchor ? [{ id: note.id, anchor: note.anchor }] : [])),
    [notes],
  );
  const matched = useMemo(() => (matchedIds ? new Set(matchedIds) : null), [matchedIds]);
  const unanchored = matched ? notes.filter((note) => note.anchor && !matched.has(note.id)) : [];

  useEffect(() => () => {
    if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
  }, []);

  // shortcut: the bubble and hover card sit at fixed viewport points; hide them on scroll rather than follow the text.
  useEffect(() => {
    const hide = () => {
      setSelection(null);
      setHover(null);
    };
    document.addEventListener('scroll', hide, true);
    return () => document.removeEventListener('scroll', hide, true);
  }, []);

  const annotations: NoteAnnotations = {
    notes: anchored,
    onMatched: (ids) => setMatchedIds(ids),
    onSelection: setSelection,
    onAdd: (anchor, at) => openPopover({ mode: 'add', anchor, at }),
    onOpen: (noteId, at) => openPopover({ mode: 'edit', noteId, at }),
    onHover: (noteId, at) => {
      if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
      if (!noteId || !at) {
        setHover(null);
        return;
      }
      hoverTimer.current = window.setTimeout(() => setHover({ noteId, at }), HOVER_OPEN_MS);
    },
    register: (handle) => {
      handleRef.current = handle;
      if (!handle) setMatchedIds(null);
    },
  };

  // Back to where the popover was opened from: the drawer's button, or the editor (keeping its selection).
  // After a delete that button is about to go, so the editor takes focus.
  const close = (deleted = false) => {
    setPopover(null);
    const target = deleted ? null : returnFocus.current;
    if (target?.isConnected) target.focus();
    else handleRef.current?.focus();
  };

  const run = async (action: () => Promise<unknown>, done: string, deleted = false) => {
    try {
      await action();
      showToast(done, 'success');
      close(deleted);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save the note.', 'error');
    }
  };

  const attach = (noteId: string, anchor: NoteAnchor) =>
    run(() => dataStore.updateNote(effectiveViewer, noteId, { anchor }), 'Note attached to the selected text.');

  const attachToSelection = async (noteId: string) => {
    const anchor = handleRef.current?.selectionAnchor() ?? null;
    if (!anchor) {
      showToast('Select text in the page first, then choose “Attach to selection”.', 'info');
      return;
    }
    if (anchor === 'too-long') {
      showToast(TOO_LONG, 'error');
      return;
    }
    await attach(noteId, anchor);
  };

  const editing = popover?.mode === 'edit' ? notes.find((note) => note.id === popover.noteId) : undefined;
  const hovered = hover && !popover ? notes.find((note) => note.id === hover.noteId) : undefined;

  const layer = createPortal(
    <>
      {selection && !popover ? (
        <button
          type="button"
          className={styles.bubble}
          style={place(selection.at, 140)}
          aria-label="Add note to selected text"
          title={`Add note (${ADD_NOTE_SHORTCUT})`}
          // Keep the editor's focus and selection while pressing.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => openPopover({ mode: 'add', anchor: selection.anchor, at: selection.at })}
        >
          <MessageSquarePlus size={14} aria-hidden="true" />
          <span>Add note</span>
        </button>
      ) : null}

      {hovered ? (
        <div className={styles.hoverCard} style={place(hover!.at, 280)} role="tooltip">
          <p className={styles.hoverText}>{hovered.contentMd.trim() || hovered.title}</p>
          <p className={styles.hoverHint}>Click to edit</p>
        </div>
      ) : null}

      {popover?.mode === 'add' ? (
        <NotePopover title="Add note" at={popover.at} onClose={() => close()}>
          {popover.anchor === 'too-long' ? (
            <>
              <p className={styles.message}>{TOO_LONG}</p>
              <div className={styles.actions}>
                <Button size="sm" onClick={() => close()}>
                  Close
                </Button>
              </div>
            </>
          ) : (
            <NoteForm
              quote={popover.anchor.quote}
              initial=""
              submitLabel="Add note"
              onCancel={() => close()}
              onSubmit={(text) => {
                const anchor = popover.anchor as NoteAnchor;
                return run(
                  () =>
                    dataStore.createNote(effectiveViewer, {
                      title: noteTitleFrom(text, noteTitleFrom(anchor.quote, `Note on ${pageTitle}`)),
                      contentMd: text.trim(),
                      topicId,
                      pageId,
                      anchor,
                    }),
                  'Note added.',
                );
              }}
              extra={
                unanchored.length > 0 ? (
                  <div className={styles.attachList}>
                    <p className={styles.attachHeading}>Or attach an unanchored note here</p>
                    <ul>
                      {unanchored.map((note) => (
                        <li key={note.id}>
                          <button type="button" className={styles.attachButton} onClick={() => void attach(note.id, popover.anchor as NoteAnchor)}>
                            {note.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null
              }
            />
          )}
        </NotePopover>
      ) : null}

      {popover?.mode === 'edit' && editing ? (
        <NotePopover title="Note" at={popover.at} onClose={() => close()}>
          <NoteForm
            key={editing.id}
            quote={editing.anchor?.quote}
            initial={editing.contentMd}
            submitLabel="Save"
            onCancel={() => close()}
            onSubmit={(text) => run(() => dataStore.updateNote(effectiveViewer, editing.id, { contentMd: text.trim() }), 'Note saved.')}
            onDelete={() => run(() => dataStore.deleteNote(effectiveViewer, editing.id), 'Note deleted.', true)}
            fullEditorHref={`/notes/${editing.id}`}
          />
        </NotePopover>
      ) : null}
    </>,
    document.body,
  );

  return {
    annotations,
    layer,
    matched,
    reveal: (noteId) => handleRef.current?.reveal(noteId) ?? false,
    attachToSelection,
    edit: (noteId, at) => openPopover({ mode: 'edit', noteId, at }),
  };
}

/** Below the point (the phone's own selection menu sits above it) if it fits there, else above, always inside the viewport. */
function place(at: PopoverPoint, width: number, height = 160) {
  const left = Math.max(8, Math.min(at.left, window.innerWidth - width - 8));
  const top = Math.max(8, at.bottom + 8);
  if (top + height + 8 <= window.innerHeight) {
    return { left, top, maxHeight: window.innerHeight - top - 8 };
  }
  const above = Math.max(8, window.innerHeight - at.top + 8);
  const bottom = above + height + 8 <= window.innerHeight ? above : 8;
  return { left, bottom, maxHeight: window.innerHeight - bottom - 8 };
}

function NotePopover({ title, at, onClose, children }: { title: string; at: PopoverPoint; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // The content decides the height, so measure it (max-height may be cutting it off) before the first paint.
  useLayoutEffect(() => {
    const el = ref.current!;
    setHeight(el.scrollHeight + el.offsetHeight - el.clientHeight);
  }, []);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('textarea, button')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
      }
    };
    const onOutside = (event: PointerEvent) => {
      if (ref.current && event.target instanceof Node && !ref.current.contains(event.target)) closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside, true);
    };
  }, []);

  // Keep Tab inside the popover until it is closed.
  const trapTab = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Tab' || !ref.current) return;
    const focusable = [...ref.current.querySelectorAll<HTMLElement>('textarea, button, a[href]')].filter((el) => !el.hasAttribute('disabled'));
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div ref={ref} className={styles.popover} style={place(at, 320, height)} role="dialog" aria-labelledby={titleId} onKeyDown={trapTab}>
      <h2 id={titleId} className={styles.popoverTitle}>
        {title}
      </h2>
      {children}
    </div>
  );
}

interface NoteFormProps {
  quote?: string;
  initial: string;
  submitLabel: string;
  onSubmit(text: string): Promise<void>;
  onCancel(): void;
  onDelete?: () => Promise<void>;
  fullEditorHref?: string;
  extra?: ReactNode;
}

function NoteForm({ quote, initial, submitLabel, onSubmit, onCancel, onDelete, fullEditorHref, extra }: NoteFormProps) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const textId = useId();

  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    await action();
    setBusy(false);
  };

  if (confirming && onDelete) {
    return (
      <>
        <p className={styles.message}>Delete this note? This can’t be undone.</p>
        <div className={styles.actions}>
          <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
            Keep
          </Button>
          <Button size="sm" variant="danger" disabled={busy} onClick={() => void act(onDelete)}>
            Delete
          </Button>
        </div>
      </>
    );
  }

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        void act(() => onSubmit(text));
      }}
    >
      {quote ? <blockquote className={styles.quote}>{quote}</blockquote> : null}
      <label htmlFor={textId} className="sr-only">
        Note text
      </label>
      <textarea
        id={textId}
        className={styles.textarea}
        rows={3}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Your note…"
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <div className={styles.actions}>
        {onDelete ? (
          <Button size="sm" variant="ghost" className={styles.deleteButton} onClick={() => setConfirming(true)}>
            Delete
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" type="submit" disabled={busy || (!onDelete && !text.trim())}>
          {submitLabel}
        </Button>
      </div>
      {fullEditorHref ? (
        <Link to={fullEditorHref} className={styles.fullLink}>
          Open in full editor
        </Link>
      ) : null}
      {extra}
    </form>
  );
}
