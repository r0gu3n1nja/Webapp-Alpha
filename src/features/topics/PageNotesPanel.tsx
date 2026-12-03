import { ArrowUpRight, Link2, LocateFixed, Pencil, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import type { Note } from '../../types/models';
import { formatRelativeTime } from '../../utils/dates';
import { ADD_NOTE_SHORTCUT, noteTitleFrom } from './InlineNotes';
import type { InlineNotes } from './InlineNotes';
import styles from './PageNotesPanel.module.css';

export const NOTES_DRAWER_ID = 'page-notes-drawer';

interface PageNotesPanelProps {
  topicId: string;
  pageId: string;
  pageTitle: string;
  notes: Note[];
  inlineNotes: InlineNotes;
  open: boolean;
  /** Overlay mode (narrow screens): Esc closes and focus goes back to the toggle. */
  overlay: boolean;
  onClose: () => void;
}

/** The page's notes in a drawer: in the text (page order), unanchored, and page notes without a quote. */
export function PageNotesPanel({ topicId, pageId, pageTitle, notes, inlineNotes, open, overlay, onClose }: PageNotesPanelProps) {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const panelRef = useRef<HTMLElement>(null);

  const { matched } = inlineNotes;
  const order = matched ? [...matched] : [];
  const inText = notes
    .filter((note) => note.anchor && matched?.has(note.id))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  // While the editor isn't showing (raw Markdown) nothing can be matched; don't call those notes unanchored.
  const unanchored = matched ? notes.filter((note) => note.anchor && !matched.has(note.id)) : [];
  const waiting = matched ? [] : notes.filter((note) => note.anchor);
  const pageNotes = notes.filter((note) => !note.anchor);

  useEffect(() => {
    if (!open || !overlay) return;
    panelRef.current?.querySelector<HTMLElement>('button, input')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('[role="dialog"]')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, overlay, onClose]);

  const handleQuickAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!content.trim() && !title.trim()) {
      return;
    }

    try {
      setSaving(true);
      await dataStore.createNote(effectiveViewer, {
        title: title.trim() || noteTitleFrom(content, `Note on ${pageTitle}`),
        contentMd: content.trim(),
        topicId,
        pageId,
      });

      setTitle('');
      setContent('');
      showToast('Note added to this page.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save note.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const editAt = (noteId: string) => (event: MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    inlineNotes.edit(noteId, { left: rect.left - 200, top: rect.top, bottom: rect.bottom });
  };

  const card = (note: Note, kind: 'inText' | 'unanchored' | 'waiting' | 'page') => (
    <li key={note.id} className={styles.noteCard}>
      <span className={styles.noteTitle}>{note.title}</span>
      {note.anchor ? (
        <blockquote className={`${styles.quote} ${kind === 'unanchored' ? styles.quoteLost : ''}`}>
          {kind === 'unanchored' ? <span className="sr-only">No longer in the page: </span> : null}
          {note.anchor.quote}
        </blockquote>
      ) : null}
      {note.contentMd.trim() ? <p className={styles.noteExcerpt}>{note.contentMd.trim()}</p> : null}
      <div className={styles.cardActions}>
        {kind === 'inText' ? (
          <button
            type="button"
            className={styles.cardAction}
            onClick={() => {
              if (!inlineNotes.reveal(note.id)) showToast('That text is no longer in the page.', 'info');
              else if (overlay) onClose();
            }}
          >
            <LocateFixed size={13} aria-hidden="true" />
            <span>Show in page</span>
          </button>
        ) : null}
        {kind === 'unanchored' ? (
          <button
            type="button"
            className={styles.cardAction}
            // Keep the page's selection: the editor's selection is what gets attached.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void inlineNotes.attachToSelection(note.id)}
          >
            <Link2 size={13} aria-hidden="true" />
            <span>Attach to selection</span>
          </button>
        ) : null}
        <button type="button" className={styles.cardAction} onClick={editAt(note.id)} aria-label={`Edit or delete “${note.title}”`}>
          <Pencil size={13} aria-hidden="true" />
          <span>Edit</span>
        </button>
      </div>
      <div className={styles.noteFooter}>
        <time dateTime={note.updatedAt} className="tabular-nums">
          {formatRelativeTime(note.updatedAt)}
        </time>
        <Link to={`/notes/${note.id}`} className={styles.openLink}>
          <span>Open in full editor</span>
          <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      </div>
    </li>
  );

  const section = (heading: string, list: Note[], kind: 'inText' | 'unanchored' | 'waiting' | 'page', hint?: string) =>
    list.length > 0 ? (
      <section className={styles.section} aria-label={heading}>
        <h3 className={styles.sectionHeading}>
          {heading} <span className="tabular-nums">({list.length})</span>
        </h3>
        {hint ? <p className={styles.hint}>{hint}</p> : null}
        <ul className={styles.list}>{list.map((note) => card(note, kind))}</ul>
      </section>
    ) : null;

  return (
    <aside
      ref={panelRef}
      id={NOTES_DRAWER_ID}
      className={`${styles.panel} ${overlay ? styles.overlay : ''}`}
      aria-labelledby="page-notes-heading"
      hidden={!open}
    >
      <div className={styles.header}>
        <h2 id="page-notes-heading" className={styles.heading}>
          Notes on this page <span className={`${styles.count} tabular-nums`}>{notes.length}</span>
        </h2>
        <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close notes">
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form className={styles.quickForm} onSubmit={handleQuickAdd}>
        <label htmlFor="quick-note-title" className="sr-only">
          Note title (optional)
        </label>
        <input
          id="quick-note-title"
          type="text"
          className={styles.input}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Note title (optional)"
        />
        <label htmlFor="quick-note-body" className="sr-only">
          Quick note content
        </label>
        <textarea
          id="quick-note-body"
          className={styles.textarea}
          rows={3}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="Jot down a takeaway or question…"
        />
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          disabled={saving || (!title.trim() && !content.trim())}
          className={styles.addButton}
        >
          <Plus size={14} aria-hidden="true" />
          <span>{saving ? 'Saving…' : 'Add note'}</span>
        </Button>
      </form>

      {notes.length === 0 ? (
        <p className={styles.empty}>
          No notes on this page yet. Select text in the page and press {ADD_NOTE_SHORTCUT} (or “Add note”) to note on it.
        </p>
      ) : (
        <>
          {section('In the text', inText, 'inText')}
          {section(
            'Unanchored notes',
            unanchored,
            'unanchored',
            'Their text was changed or removed. Select text in the page, then “Attach to selection”.',
          )}
          {section('On highlighted text', waiting, 'waiting', 'Highlights show in the editor, not in raw Markdown.')}
          {section('Page notes', pageNotes, 'page')}
        </>
      )}
    </aside>
  );
}
