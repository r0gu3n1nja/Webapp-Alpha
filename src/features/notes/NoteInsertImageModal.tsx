import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import styles from './NoteModals.module.css';

interface NoteInsertImageModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (markdown: string) => void;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function NoteInsertImageModal({
  open,
  onClose,
  onInsert,
}: NoteInsertImageModalProps) {
  const [url, setUrl] = useState('');
  const [alt, setAlt] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    setUrl('');
    setAlt('');
    setError(null);
    onClose();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedUrl = url.trim();
    if (!isValidHttpUrl(trimmedUrl)) {
      setError('Enter a valid http:// or https:// image URL.');
      return;
    }

    const safeAlt = alt.trim().replace(/[\[\]]/g, '');
    onInsert(`![${safeAlt || 'Diagram'}](${trimmedUrl})`);
    handleClose();
  };

  return (
    <Modal open={open} title="Insert image by URL" onClose={handleClose} maxWidth="sm">
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.field}>
          <label htmlFor="note-image-url" className={styles.label}>
            Image URL
          </label>
          <input
            id="note-image-url"
            type="url"
            className={styles.input}
            value={url}
            onChange={(event) => {
              setUrl(event.target.value);
              if (error) {
                setError(null);
              }
            }}
            placeholder="https://example.com/architecture.png"
            autoFocus
            required
          />
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <div className={styles.field}>
          <label htmlFor="note-image-alt" className={styles.label}>
            Alt text (optional)
          </label>
          <input
            id="note-image-alt"
            type="text"
            className={styles.input}
            value={alt}
            onChange={(event) => setAlt(event.target.value)}
            placeholder="Worker node pipeline diagram"
          />
        </div>

        <p className={styles.hint}>
          URL-only for now. Local image uploads will be supported once backed by Supabase Storage.
        </p>

        <div className={styles.actions}>
          <Button variant="ghost" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Insert image
          </Button>
        </div>
      </form>
    </Modal>
  );
}
