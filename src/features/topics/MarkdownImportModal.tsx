import { Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import { parseMarkdownIntoPages } from '../../utils/markdownImport';
import styles from './MarkdownImportModal.module.css';

interface MarkdownImportModalProps {
  open: boolean;
  topicId: string;
  existingPageCount: number;
  onClose: () => void;
}

export function MarkdownImportModal({
  open,
  topicId,
  existingPageCount,
  onClose,
}: MarkdownImportModalProps) {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [rawMd, setRawMd] = useState('');
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [updateDescription, setUpdateDescription] = useState(true);
  const [fileName, setFileName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => parseMarkdownIntoPages(rawMd), [rawMd]);

  const reset = () => {
    setRawMd('');
    setMode('append');
    setUpdateDescription(true);
    setFileName(null);
    setError(null);
  };

  const handleClose = () => {
    if (!submitting) {
      reset();
      onClose();
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawMd(reader.result);
        setFileName(file.name);
        setError(null);
      }
    };
    reader.onerror = () => {
      setError('Could not read the selected Markdown file.');
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (parsed.pages.length === 0) {
      setError('Add at least one "## Heading" section so Learning Hub can split pages.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      const created = await dataStore.importMarkdownToTopic(effectiveViewer, topicId, {
        mode,
        description: parsed.description,
        updateDescription: Boolean(parsed.description) && updateDescription,
        pages: parsed.pages,
      });
      showToast(
        `Imported ${created.length} ${created.length === 1 ? 'page' : 'pages'}.`,
        'success',
      );
      reset();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import Markdown.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} title="Import Markdown" onClose={handleClose}>
      <form className={styles.form} onSubmit={handleSubmit}>
        <p className={styles.helper}>
          Paste Markdown or upload a <code>.md</code> file. Each top-level{' '}
          <code>## Heading</code> becomes a page in order, and text before the first{' '}
          <code>## </code> becomes the topic description.
        </p>

        <div className={styles.uploadRow}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            className="sr-only"
            onChange={handleFileChange}
            tabIndex={-1}
            aria-hidden="true"
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} aria-hidden="true" />
            <span>Upload .md file</span>
          </Button>
          {fileName ? <span className={styles.fileName}>{fileName}</span> : null}
        </div>

        <div className={styles.field}>
          <label htmlFor="import-md-textarea" className={styles.label}>
            Markdown source
          </label>
          <textarea
            id="import-md-textarea"
            className={styles.textarea}
            rows={8}
            value={rawMd}
            onChange={(event) => setRawMd(event.target.value)}
            placeholder={
              'Short overview for the topic description.\n\n## Page One\nContent for the first page.\n\n## Page Two\nContent for the second page.'
            }
          />
        </div>

        {existingPageCount > 0 ? (
          <fieldset className={styles.fieldset}>
            <legend className={styles.label}>Existing Markdown pages ({existingPageCount})</legend>
            <div className={styles.radioRow}>
              <label className={styles.radioOption}>
                <input
                  type="radio"
                  name="import-mode"
                  value="append"
                  checked={mode === 'append'}
                  onChange={() => setMode('append')}
                />
                <span>Append after existing pages</span>
              </label>
              <label className={styles.radioOption}>
                <input
                  type="radio"
                  name="import-mode"
                  value="replace"
                  checked={mode === 'replace'}
                  onChange={() => setMode('replace')}
                />
                <span>
                  Replace {existingPageCount === 1 ? 'the existing Markdown page' : `all ${existingPageCount} existing Markdown pages`}
                </span>
              </label>
            </div>
            {mode === 'replace' ? (
              <p className={styles.replaceWarning}>
                Replacing removes the existing Markdown pages and their completion progress in this topic.
                HTML documents stay.
              </p>
            ) : null}
          </fieldset>
        ) : null}

        {parsed.description ? (
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={updateDescription}
              onChange={(event) => setUpdateDescription(event.target.checked)}
            />
            <span>Update topic description from text before first ## heading</span>
          </label>
        ) : null}

        {rawMd.trim() ? (
          <div className={styles.previewBox}>
            <div className={styles.previewHeader}>
              <span className={styles.previewTitle}>Split preview</span>
              <span className={`${styles.previewCount} tabular-nums`}>
                {parsed.pages.length}{' '}
                {parsed.pages.length === 1 ? 'page' : 'pages'} detected
              </span>
            </div>
            {parsed.pages.length === 0 ? (
              <p className={styles.previewEmpty}>
                No <code>## </code> headings found yet.
              </p>
            ) : (
              <ol className={styles.previewList}>
                {parsed.pages.map((page, index) => (
                  <li key={`${page.title}-${index}`} className={styles.previewItem}>
                    <span className={`${styles.previewIndex} tabular-nums`}>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className={styles.previewItemTitle}>{page.title}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ) : null}

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.actions}>
          <Button variant="ghost" onClick={handleClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={mode === 'replace' && existingPageCount > 0 ? 'danger' : 'primary'}
            disabled={submitting || parsed.pages.length === 0}
          >
            {submitting
              ? 'Importing…'
              : `Import ${parsed.pages.length || ''} ${
                  parsed.pages.length === 1 ? 'page' : 'pages'
                }`}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
