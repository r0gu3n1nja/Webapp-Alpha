import { Code2, PenTool } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import type { Visibility } from '../../types/models';
import { formatShortDate } from '../../utils/dates';
import type { ItemBlockKind } from '../../utils/itemBlock';
import styles from '../notes/NoteModals.module.css';

export interface PickerItem {
  id: string;
  title: string;
  updatedAt: string;
  visibility: Visibility;
}

interface ItemPickerModalProps {
  kind: ItemBlockKind | null;
  items: PickerItem[] | null;
  onClose: () => void;
  onSelect: (item: PickerItem) => void;
}

/** Picks the snippet or whiteboard for a /snippet or /whiteboard block. */
export function ItemPickerModal({ kind, items, onClose, onSelect }: ItemPickerModalProps) {
  const Icon = kind === 'snippet' ? Code2 : PenTool;
  const noun = kind === 'snippet' ? 'snippet' : 'whiteboard';
  return (
    <Modal open={kind !== null} title={`Insert a ${noun}`} onClose={onClose} maxWidth="sm">
      <div className={styles.form}>
        {items === null ? (
          <p className={styles.empty} role="status">Loading…</p>
        ) : items.length === 0 ? (
          <p className={styles.empty}>No {noun}s yet.</p>
        ) : (
          <ul className={styles.boardList}>
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={styles.boardItem}
                  onClick={() => {
                    onSelect(item);
                    onClose();
                  }}
                >
                  <span className={styles.boardIcon} aria-hidden="true">
                    <Icon size={15} />
                  </span>
                  <span className={styles.boardMeta}>
                    <span className={styles.boardTitle}>{item.title}</span>
                    <span className={styles.boardSub}>Updated {formatShortDate(item.updatedAt)}</span>
                  </span>
                  <VisibilityBadge visibility={item.visibility} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className={styles.hint}>
          Share pages show it only if the {noun} itself is set to “Anyone with link” and belongs to the
          shared topic; otherwise they show “Unavailable item” with no title.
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

interface PageTitleModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (title: string) => void;
}

/** Title for a /page block's new private page. */
export function PageTitleModal({ open, onClose, onSubmit }: PageTitleModalProps) {
  const [title, setTitle] = useState('');

  const close = () => {
    setTitle('');
    onClose();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(title.trim() || 'Untitled page');
    close();
  };

  return (
    <Modal open={open} title="New page" onClose={close} maxWidth="sm">
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.field}>
          <label htmlFor="editor-new-page-title" className={styles.label}>
            Page title
          </label>
          <input
            id="editor-new-page-title"
            type="text"
            className={styles.input}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Untitled page"
            autoFocus
          />
        </div>
        <p className={styles.hint}>Creates a private page in this topic and links to it here.</p>
        <div className={styles.actions}>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Create page
          </Button>
        </div>
      </form>
    </Modal>
  );
}
