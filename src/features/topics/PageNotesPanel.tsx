import { ArrowUpRight, Plus } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { isOwner } from '../../auth/permissions';
import { Button } from '../../components/Button';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import type { Note } from '../../types/models';
import { formatRelativeTime } from '../../utils/dates';
import styles from './PageNotesPanel.module.css';

interface PageNotesPanelProps {
  topicId: string;
  pageId: string;
  pageTitle: string;
  notes: Note[];
}

export function PageNotesPanel({
  topicId,
  pageId,
  pageTitle,
  notes,
}: PageNotesPanelProps) {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  const viewerIsOwner = isOwner(effectiveViewer);

  const handleQuickAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!content.trim() && !title.trim()) {
      return;
    }

    try {
      setSaving(true);
      const derivedTitle =
        title.trim() ||
        content
          .trim()
          .split('\n')[0]
          .replace(/^#+\s*/, '')
          .slice(0, 60) ||
        `Note on ${pageTitle}`;

      await dataStore.createNote(effectiveViewer, {
        title: derivedTitle,
        contentMd: content.trim(),
        topicId,
        pageId,
        visibility: 'private',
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

  return (
    <aside className={styles.panel} aria-labelledby="page-notes-heading">
      <div className={styles.header}>
        <h2 id="page-notes-heading" className={styles.heading}>
          {viewerIsOwner ? 'My notes on this page' : 'Notes on this page'}
        </h2>
        <span className={`${styles.count} tabular-nums`}>{notes.length}</span>
      </div>

      {viewerIsOwner ? (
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
      ) : null}

      {notes.length === 0 ? (
        <p className={styles.empty}>
          {viewerIsOwner
            ? 'No notes linked to this page yet.'
            : 'No shared notes on this page.'}
        </p>
      ) : (
        <ul className={styles.list}>
          {notes.map((note) => (
            <li key={note.id} className={styles.noteCard}>
              <div className={styles.noteTop}>
                <span className={styles.noteTitle}>{note.title}</span>
                <VisibilityBadge visibility={note.visibility} />
              </div>
              {note.contentMd.trim() ? (
                <p className={styles.noteExcerpt}>{note.contentMd.trim()}</p>
              ) : null}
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
          ))}
        </ul>
      )}
    </aside>
  );
}
