import { PenTool } from 'lucide-react';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import type { Whiteboard } from '../../types/models';
import { formatShortDate } from '../../utils/dates';
import styles from './NoteModals.module.css';

interface NoteLinkWhiteboardModalProps {
  open: boolean;
  whiteboards: Whiteboard[];
  onClose: () => void;
  onSelect: (board: Whiteboard) => void;
}

export function NoteLinkWhiteboardModal({
  open,
  whiteboards,
  onClose,
  onSelect,
}: NoteLinkWhiteboardModalProps) {
  return (
    <Modal open={open} title="Link a whiteboard" onClose={onClose} maxWidth="sm">
      <div className={styles.form}>
        {whiteboards.length === 0 ? (
          <p className={styles.empty}>
            No whiteboards are available yet. Create a whiteboard in Phase 4 to link it here.
          </p>
        ) : (
          <ul className={styles.boardList}>
            {whiteboards.map((board) => (
              <li key={board.id}>
                <button
                  type="button"
                  className={styles.boardItem}
                  onClick={() => {
                    onSelect(board);
                    onClose();
                  }}
                >
                  <span className={styles.boardIcon} aria-hidden="true">
                    <PenTool size={15} />
                  </span>
                  <span className={styles.boardMeta}>
                    <span className={styles.boardTitle}>{board.title}</span>
                    <span className={styles.boardSub}>
                      Updated {formatShortDate(board.updatedAt)}
                    </span>
                  </span>
                  <VisibilityBadge visibility={board.visibility} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className={styles.hint}>
          Inserts an internal link to <code>/boards/:id</code>. Friends who cannot access the linked
          whiteboard will see “Unavailable item” with no title.
        </p>

        <div className={styles.actions}>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
