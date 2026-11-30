import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { canEdit, isOwner } from '../../auth/permissions';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { Modal } from '../../components/Modal';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import type { Whiteboard } from '../../types/models';
import { formatRelativeTime } from '../../utils/dates';
import { UNAVAILABLE_ITEM_LABEL } from '../../utils/unavailableItem';
import styles from './WhiteboardsListPage.module.css';

export function WhiteboardsListPage() {
  const navigate = useNavigate();
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const ownerMode = isOwner(effectiveViewer);
  const [creating, setCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Whiteboard | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { data, loading, error, reload } = useAsyncResource(async () => {
    const [boards, topics] = await Promise.all([
      dataStore.getWhiteboards(effectiveViewer),
      dataStore.getTopics(effectiveViewer),
    ]);
    return { boards, topicNames: new Map(topics.map((topic) => [topic.id, topic.name])) };
  }, [effectiveViewer?.id, effectiveViewer?.role]);

  const handleCreate = async () => {
    try {
      setCreating(true);
      const board = await dataStore.createWhiteboard(effectiveViewer, { title: 'Untitled whiteboard' });
      navigate(`/boards/${board.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create whiteboard.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) {
      return;
    }
    try {
      setDeleting(true);
      await dataStore.deleteWhiteboard(effectiveViewer, pendingDelete.id);
      showToast('Whiteboard deleted.', 'info');
      setPendingDelete(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete whiteboard.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className={styles.status} role="status">
        Loading whiteboards…
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        tone="error"
        title="Could not load whiteboards"
        description={error ?? 'An unexpected error occurred while reading your whiteboards.'}
        action={
          <Button variant="primary" onClick={() => void reload()}>
            Try again
          </Button>
        }
      />
    );
  }

  const newButton = ownerMode ? (
    <Button variant="primary" disabled={creating} onClick={() => void handleCreate()}>
      <Plus size={15} aria-hidden="true" />
      <span>{creating ? 'Creating…' : 'New board'}</span>
    </Button>
  ) : null;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Whiteboards</h1>
        {data.boards.length > 0 ? newButton : null}
      </header>

      {data.boards.length === 0 ? (
        <EmptyState
          title={ownerMode ? 'No whiteboards yet' : 'No shared whiteboards yet'}
          description={
            ownerMode
              ? 'Sketch pipelines, topologies and attack paths on a board.'
              : 'Whiteboards shared with friends will appear here.'
          }
          action={newButton ?? undefined}
        />
      ) : (
        <ul className={styles.list}>
          {data.boards.map((board) => (
            <li key={board.id} className={styles.item}>
              <Link to={`/boards/${board.id}`} className={styles.itemLink}>
                <span className={styles.itemTitle}>{board.title}</span>
                <span className={styles.itemMeta}>
                  <VisibilityBadge visibility={board.visibility} compact />
                  {board.topicId ? (
                    <span>{data.topicNames.get(board.topicId) ?? UNAVAILABLE_ITEM_LABEL}</span>
                  ) : null}
                  <span>Updated {formatRelativeTime(board.updatedAt)}</span>
                </span>
              </Link>
              {canEdit(effectiveViewer, board) ? (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Delete ${board.title}`}
                  onClick={() => setPendingDelete(board)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={pendingDelete !== null}
        title="Delete whiteboard?"
        onClose={() => setPendingDelete(null)}
        maxWidth="sm"
      >
        <p className={styles.confirmText}>
          Delete <strong>{pendingDelete?.title}</strong>? This permanently removes the board and its
          share link.
        </p>
        <div className={styles.confirmActions}>
          <Button variant="ghost" onClick={() => setPendingDelete(null)}>
            Cancel
          </Button>
          <Button variant="danger" disabled={deleting} onClick={() => void handleConfirmDelete()}>
            {deleting ? 'Deleting…' : 'Delete board'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
