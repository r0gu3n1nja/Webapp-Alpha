import { ArrowLeft, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { isOwner } from '../../auth/permissions';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { NotesSnippetsTabs } from '../../components/NotesSnippetsTabs';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import { useNotesWorkspace } from '../../hooks/useNotesData';
import { formatShortDate } from '../../utils/dates';
import { UNAVAILABLE_ITEM_LABEL } from '../../utils/unavailableItem';
import { NoteEditorPane } from './NoteEditorPane';
import styles from './NotesPage.module.css';

export function NotesPage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const ownerMode = isOwner(effectiveViewer);

  const { data, loading, error, reload } = useNotesWorkspace(effectiveViewer);
  const [filterQuery, setFilterQuery] = useState('');
  const [creating, setCreating] = useState(false);

  const filteredNotes = useMemo(() => {
    const allNotes = data?.notes ?? [];
    const q = filterQuery.trim().toLowerCase();
    if (!q) {
      return allNotes;
    }

    const tagNeedle = q.startsWith('#') ? q.slice(1) : q;
    return allNotes.filter((note) => {
      if (q.startsWith('#')) {
        return note.tags.some((tag) => tag.includes(tagNeedle));
      }
      return (
        note.title.toLowerCase().includes(q) ||
        note.tags.some((tag) => tag.includes(q))
      );
    });
  }, [data?.notes, filterQuery]);

  const selectedNote = useMemo(() => {
    if (!data) {
      return null;
    }
    if (id) {
      return data.notes.find((note) => note.id === id) ?? null;
    }
    return filteredNotes[0] ?? data.notes[0] ?? null;
  }, [data, filteredNotes, id]);

  const isUnavailableId = Boolean(id && data && !data.notes.some((note) => note.id === id));

  const handleCreateNote = async () => {
    try {
      setCreating(true);
      const created = await dataStore.createNote(effectiveViewer, {
        title: 'Untitled note',
        contentMd: '',
        visibility: 'private',
      });
      navigate(`/notes/${created.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create note.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleted = (deletedId: string) => {
    const remaining = (data?.notes ?? []).filter((item) => item.id !== deletedId);
    if (remaining.length > 0) {
      navigate(`/notes/${remaining[0].id}`, { replace: true });
    } else {
      navigate('/notes', { replace: true });
    }
  };

  if (loading && !data) {
    return (
      <div className={styles.statusShell} role="status">
        Loading notes…
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        tone="error"
        title="Could not load notes"
        description={error ?? 'An unexpected error occurred while reading your notes.'}
        action={
          <Button variant="primary" onClick={() => void reload()}>
            Try again
          </Button>
        }
      />
    );
  }

  return (
    <div className={`${styles.layout} ${id ? styles.hasSelection : ''}`}>
      <aside className={styles.rail} aria-label="Notes list">
        <NotesSnippetsTabs active="notes" />

        <div className={styles.railControls}>
          <div className={styles.searchWrap}>
            <Search size={14} className={styles.searchIcon} aria-hidden="true" />
            <label htmlFor="notes-filter" className="sr-only">
              Filter notes by title or tag
            </label>
            <input
              id="notes-filter"
              type="search"
              className={styles.searchInput}
              value={filterQuery}
              onChange={(event) => setFilterQuery(event.target.value)}
              placeholder="Filter title or #tag…"
            />
          </div>

          {ownerMode ? (
            <Button
              variant="primary"
              size="sm"
              className={styles.newButton}
              disabled={creating}
              onClick={() => void handleCreateNote()}
            >
              <Plus size={15} aria-hidden="true" />
              <span>{creating ? 'Creating…' : 'New note'}</span>
            </Button>
          ) : null}
        </div>

        <div className={styles.listHeader}>
          <span className={styles.listCount}>
            {filteredNotes.length} {filteredNotes.length === 1 ? 'note' : 'notes'}
          </span>
        </div>

        {filteredNotes.length === 0 ? (
          <div className={styles.railEmpty}>
            <p className={styles.railEmptyTitle}>
              {data.notes.length === 0 ? 'No notes yet' : 'No matching notes'}
            </p>
            <p className={styles.railEmptyText}>
              {data.notes.length === 0
                ? ownerMode
                  ? 'Create a study note to capture checklists, commands, and diagrams.'
                  : 'No shared notes are visible right now.'
                : 'Try clearing the filter or searching another #tag.'}
            </p>
          </div>
        ) : (
          <ul className={styles.list}>
            {filteredNotes.map((note) => {
              const isSelected = selectedNote?.id === note.id && !isUnavailableId;
              const accessibleTopic = note.topicId ? data.topicsById.get(note.topicId) : undefined;
              return (
                <li key={note.id}>
                  <Link
                    to={`/notes/${note.id}`}
                    className={`${styles.listItem} ${isSelected ? styles.listItemActive : ''}`}
                    aria-current={isSelected ? 'page' : undefined}
                  >
                    <div className={styles.itemTop}>
                      <span className={styles.itemTitle}>{note.title}</span>
                      <VisibilityBadge visibility={note.visibility} compact />
                    </div>

                    <div className={styles.itemMeta}>
                      <span>{formatShortDate(note.updatedAt)}</span>
                      {note.topicId ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={styles.itemTopic}>
                            {accessibleTopic?.name ?? UNAVAILABLE_ITEM_LABEL}
                          </span>
                        </>
                      ) : null}
                    </div>

                    {note.tags.length > 0 ? (
                      <div className={styles.itemTags}>
                        {note.tags.slice(0, 3).map((tag) => (
                          <span key={tag} className={styles.itemTag}>
                            #{tag}
                          </span>
                        ))}
                        {note.tags.length > 3 ? (
                          <span className={styles.itemTag}>+{note.tags.length - 3}</span>
                        ) : null}
                      </div>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <section className={styles.main} aria-label="Note workspace">
        {id ? (
          <div className={styles.mobileBackRow}>
            <Link to="/notes" className={styles.mobileBackLink}>
              <ArrowLeft size={14} aria-hidden="true" />
              <span>All notes</span>
            </Link>
          </div>
        ) : null}

        {isUnavailableId ? (
          <EmptyState
            title="Not available"
            description="This note does not exist or is not shared with your current role."
            action={
              <Button variant="secondary" onClick={() => navigate('/notes')}>
                Back to notes
              </Button>
            }
          />
        ) : selectedNote ? (
          <NoteEditorPane
            note={selectedNote}
            topics={data.topics}
            topicsById={data.topicsById}
            pagesByTopicId={data.pagesByTopicId}
            pagesById={data.pagesById}
            whiteboards={data.whiteboards}
            editable={ownerMode}
            onDeleted={handleDeleted}
          />
        ) : (
          <EmptyState
            title={ownerMode ? 'Start your first study note' : 'No shared notes yet'}
            description={
              ownerMode
                ? 'Capture lab checklists, troubleshooting notes, and reusable code blocks.'
                : 'Notes shared with friends will appear here once available.'
            }
            action={
              ownerMode ? (
                <Button variant="primary" onClick={() => void handleCreateNote()}>
                  <Plus size={15} aria-hidden="true" />
                  <span>New note</span>
                </Button>
              ) : undefined
            }
          />
        )}
      </section>
    </div>
  );
}
