import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { Cover } from '../../components/Cover';
import { Modal } from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { slug } from '../../data/exportData';
import { dataStore } from '../../data/store';
import type { Page, Topic } from '../../types/models';
import { coverFor } from '../../utils/covers';
import { readDocumentFile } from '../../utils/documentFile';
import type { DocumentFile } from '../../utils/documentFile';
import { saveFile } from '../../utils/saveFile';
import styles from './HtmlDocumentPage.module.css';
import reader from './PageReaderPage.module.css';
import { PageSwitcher } from './PageSwitcher';

interface HtmlDocumentPageProps {
  topic: Topic;
  page: Page;
  pages: Page[];
  completedPageIds: ReadonlySet<string>;
  editable: boolean;
}

/** An HTML document: its file is untrusted and never rendered here, and `contentMd` is only its search text. */
export function HtmlDocumentPage({ topic, page, pages, completedPageIds, editable }: HtmlDocumentPageProps) {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replacement, setReplacement] = useState<DocumentFile | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  /** One action at a time; its message shows in the open dialog, or under the buttons. */
  const run = async (action: () => Promise<void>, failed: string) => {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : failed);
    } finally {
      setBusy(false);
    }
  };

  const closeDialog = () => {
    if (!busy) {
      setReplacement(null);
      setDeleteOpen(false);
      setError(null);
    }
  };

  const handleDownload = () =>
    run(async () => {
      const source = await dataStore.getHtmlSource(effectiveViewer, topic.id, page.id);
      if (source === null) {
        throw new Error("This document's file could not be found.");
      }
      // Not text/html: a browser that ignores the download attribute must not open it as a page of the app.
      saveFile(new Blob([source], { type: 'application/octet-stream' }), `${slug(page.title)}.html`);
    }, 'Unable to download the file.');

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // choosing the same file again must count as a change
    if (!file) {
      return;
    }
    setError(null);
    try {
      setReplacement(await readDocumentFile(file, 'html'));
    } catch (err) {
      setError(err instanceof Error ? err.message : "This file couldn't be read.");
    }
  };

  const handleReplace = ({ searchText, source }: DocumentFile) =>
    run(async () => {
      await dataStore.replaceHtmlFile(effectiveViewer, topic.id, page.id, { searchText, source });
      setReplacement(null);
      showToast('File replaced.', 'success');
    }, 'Unable to replace the file.');

  const handleDelete = () =>
    run(async () => {
      await dataStore.deletePage(effectiveViewer, topic.id, page.id);
      showToast(`Deleted "${page.title}".`, 'info');
      navigate('/');
      document.getElementById('main')?.focus({ preventScroll: true });
    }, 'Unable to delete the document.');

  const errorText = error ? (
    <p className={styles.error} role="alert">
      {error}
    </p>
  ) : null;

  return (
    <div className={reader.page}>
      <header className={reader.topBar}>
        <nav className={reader.breadcrumb} aria-label="Breadcrumb">
          <Link to="/" className={reader.crumbLink}>
            Library
          </Link>
          <span aria-hidden="true">/</span>
          <PageSwitcher
            topic={topic}
            pages={pages}
            currentPageId={page.id}
            completedPageIds={completedPageIds}
            viewer={effectiveViewer}
            canCreate={editable}
          />
          <span aria-hidden="true">/</span>
          <span className={reader.crumbCurrent}>{page.title}</span>
        </nav>
      </header>

      <article className={styles.document}>
        <Cover cover={coverFor(page)} />
        <div className={styles.text}>
          <h1 className={styles.title}>{page.title}</h1>
          <p className={styles.muted}>The viewer for HTML documents comes in the next step</p>
          {editable ? (
            <div className={styles.actions}>
              <Button variant="primary" onClick={() => void handleDownload()}>
                Download file
              </Button>
              <input
                ref={inputRef}
                type="file"
                accept=".html,.htm"
                className="sr-only"
                onChange={(event) => void handleFile(event)}
                tabIndex={-1}
                aria-hidden="true"
              />
              <Button onClick={() => inputRef.current?.click()}>
                Replace file
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setError(null);
                  setDeleteOpen(true);
                }}
              >
                Delete
              </Button>
            </div>
          ) : null}
          {replacement || deleteOpen ? null : errorText}
        </div>
      </article>

      <Modal open={replacement !== null} title="Replace file?" onClose={closeDialog} maxWidth="sm">
        <div className={styles.dialog}>
          <p>
            Replace the file of <strong>{page.title}</strong> with <strong>{replacement?.fileName}</strong>? The title,
            topic and cover stay as they are.
          </p>
          {replacement?.warnings.map((warning) => (
            <p key={warning} className={styles.warning}>
              {warning}
            </p>
          ))}
          {errorText}
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={closeDialog} disabled={busy}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => replacement && void handleReplace(replacement)} disabled={busy}>
              {busy ? 'Replacing…' : 'Replace'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={deleteOpen} title="Delete document?" onClose={closeDialog} maxWidth="sm">
        <div className={styles.dialog}>
          <p>
            Delete <strong>{page.title}</strong> and its file? This cannot be undone.
          </p>
          {errorText}
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={closeDialog} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleDelete()} disabled={busy}>
              {busy ? 'Deleting…' : 'Delete document'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
