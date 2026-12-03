import { useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import styles from './NoteModals.module.css';

interface NoteInsertImageModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (markdown: string) => void;
  /** Compresses, stores and inserts the image; rejects with a message the dialog shows. */
  onUpload: (file: File, alt: string) => Promise<void>;
}

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function NoteInsertImageModal({ open, onClose, onInsert, onUpload }: NoteInsertImageModalProps) {
  const [mode, setMode] = useState<'upload' | 'url'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [alt, setAlt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleClose = () => {
    if (busy) {
      return;
    }
    setFile(null);
    setUrl('');
    setAlt('');
    setError(null);
    onClose();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const safeAlt = alt.trim().replace(/[[\]]/g, '');
    if (mode === 'upload') {
      if (!file) {
        setError('Choose an image file.');
        return;
      }
      setBusy(true);
      try {
        await onUpload(file, safeAlt);
        setBusy(false);
        handleClose();
      } catch (err) {
        setBusy(false);
        setError(err instanceof Error ? err.message : 'The image could not be uploaded.');
      }
      return;
    }
    const trimmedUrl = url.trim();
    if (!isValidHttpUrl(trimmedUrl)) {
      setError('Enter a valid http:// or https:// image URL.');
      return;
    }
    onInsert(`![${safeAlt || 'Diagram'}](${trimmedUrl})`);
    handleClose();
  };

  const handleDrop = (event: DragEvent) => {
    const dropped = event.dataTransfer.files[0];
    if (mode === 'upload' && dropped) {
      event.preventDefault();
      setFile(dropped);
      setError(null);
    }
  };

  return (
    <Modal open={open} title="Insert image" onClose={handleClose} maxWidth="sm">
      <form className={styles.form} onSubmit={handleSubmit} onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
        <div className={styles.segmented} role="group" aria-label="Image source">
          {(['upload', 'url'] as const).map((option) => (
            <Button
              key={option}
              size="sm"
              variant={mode === option ? 'primary' : 'ghost'}
              aria-pressed={mode === option}
              disabled={busy}
              onClick={() => {
                setMode(option);
                setError(null);
              }}
            >
              {option === 'upload' ? 'Upload' : 'By URL'}
            </Button>
          ))}
        </div>

        {mode === 'upload' ? (
          <div className={styles.field}>
            <label htmlFor="note-image-file" className={styles.label}>
              Image file
            </label>
            <input
              id="note-image-file"
              type="file"
              accept={ACCEPT}
              className={styles.input}
              disabled={busy}
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setError(null);
              }}
            />
            <p className={styles.hint}>
              {file ? `Selected: ${file.name}. ` : 'Or drop an image here. '}
              PNG, JPEG, WebP or GIF; stored privately as WebP, at most 1600px and 2 MB. You can also paste or drop images straight into the text.
            </p>
          </div>
        ) : (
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
                setError(null);
              }}
              placeholder="https://example.com/architecture.png"
              autoFocus
              required
            />
          </div>
        )}

        <div className={styles.field}>
          <label htmlFor="note-image-alt" className={styles.label}>
            Alt text (optional)
          </label>
          <input
            id="note-image-alt"
            type="text"
            className={styles.input}
            value={alt}
            disabled={busy}
            onChange={(event) => setAlt(event.target.value)}
            placeholder="Worker node pipeline diagram"
          />
        </div>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.actions}>
          <Button variant="ghost" onClick={handleClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? 'Uploading…' : 'Insert image'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
