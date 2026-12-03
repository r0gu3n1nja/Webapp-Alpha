import { FileUp } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { saveWithDraft, takeDraft } from '../../data/drafts';
import { dataStore } from '../../data/store';
import type { Page } from '../../types/models';
import { onPageHide } from '../../utils/pageHide';
import { MarkdownField } from '../editor/MarkdownField';
import type { MarkdownFieldHandle } from '../editor/MarkdownField';
import type { NoteAnnotations } from '../editor/notesPlugin';
import styles from './PageInlineEditor.module.css';

interface PageInlineEditorProps {
  topicId: string;
  page: Page;
  autoFocus?: boolean;
  /** Shown before the title field (the page's completion toggle). */
  titleAdornment?: ReactNode;
  /** Inline note highlights in the content. */
  annotations?: NoteAnnotations;
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const AUTOSAVE_DEBOUNCE_MS = 650;
const IMPORT_MAX_BYTES = 1_000_000;

/** The Owner's page: title and content edited in place, autosaved. */
export function PageInlineEditor({ topicId, page, autoFocus, titleAdornment, annotations }: PageInlineEditorProps) {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();

  const [title, setTitle] = useState(page.title);
  const [contentMd, setContentMd] = useState(page.contentMd);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [pendingImport, setPendingImport] = useState<{ name: string; text: string } | null>(null);
  const fieldRef = useRef<MarkdownFieldHandle>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const lastSavedRef = useRef({ title: page.title, contentMd: page.contentMd });
  const draftRef = useRef({ title: page.title, contentMd: page.contentMd });
  const viewerRef = useRef(effectiveViewer);
  const timerRef = useRef<number | null>(null);
  // updatedAt of the stored page our edits build on; drafts made from an older one are stale.
  const baseRef = useRef(page.updatedAt);

  draftRef.current = { title, contentMd };
  viewerRef.current = effectiveViewer;

  useEffect(() => {
    setTitle(page.title);
    setContentMd(page.contentMd);
    lastSavedRef.current = { title: page.title, contentMd: page.contentMd };
    draftRef.current = { title: page.title, contentMd: page.contentMd };
    baseRef.current = page.updatedAt;
    setStatus('saved');
    // Bring back edits whose save never finished (tab closed mid-save, or the save failed).
    const draft = takeDraft<{ title: string; contentMd: string }>(`page:${page.id}`, page.updatedAt);
    if (draft) {
      setTitle(draft.title);
      setContentMd(draft.contentMd);
      showToast('Restored unsaved changes from your last visit.', 'info');
    }
  }, [page.id]);

  const persistNow = useCallback(
    async (nextTitle: string, nextContent: string) => {
      if (
        nextTitle === lastSavedRef.current.title &&
        nextContent === lastSavedRef.current.contentMd
      ) {
        return;
      }

      try {
        setStatus('saving');
        const values = { title: nextTitle, contentMd: nextContent };
        const saved = await saveWithDraft(`page:${page.id}`, values, baseRef.current, () =>
          dataStore.updatePage(effectiveViewer, topicId, page.id, values),
        );
        baseRef.current = saved.updatedAt;
        lastSavedRef.current = { title: nextTitle, contentMd: nextContent };
        setStatus('saved');
      } catch (err) {
        setStatus('error');
        showToast(err instanceof Error ? err.message : 'Autosave failed.', 'error');
      }
    },
    [effectiveViewer, page.id, showToast, topicId],
  );

  useEffect(() => {
    if (
      title === lastSavedRef.current.title &&
      contentMd === lastSavedRef.current.contentMd
    ) {
      return;
    }

    setStatus('saving');
    timerRef.current = window.setTimeout(() => {
      void persistNow(title, contentMd);
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [title, contentMd, persistNow]);

  useEffect(() => {
    const flushPending = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const current = draftRef.current;
      if (
        current.title !== lastSavedRef.current.title ||
        current.contentMd !== lastSavedRef.current.contentMd
      ) {
        lastSavedRef.current = { ...current };
        saveWithDraft(`page:${page.id}`, current, baseRef.current, () =>
          dataStore.updatePage(viewerRef.current, topicId, page.id, current),
        )
          .then((saved) => {
            baseRef.current = saved.updatedAt;
          })
          .catch((err: unknown) => {
            setStatus('error'); // the draft backup keeps the text for the next visit
            showToast(
              err instanceof Error ? err.message : 'Your last changes could not be saved.',
              'error',
            );
          });
      }
    };

    const stopListening = onPageHide(flushPending);
    return () => {
      stopListening();
      flushPending();
    };
  }, [page.id, topicId, showToast]);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    if (file.size > IMPORT_MAX_BYTES) {
      showToast('That file is larger than 1 MB.', 'error');
      return;
    }
    setPendingImport({ name: file.name, text: (await file.text()).replace(/\r\n?/g, '\n') });
  };

  const applyImport = (mode: 'replace' | 'append') => {
    if (!pendingImport) {
      return;
    }
    const current = draftRef.current.contentMd.trimEnd();
    const next = mode === 'replace' || !current ? pendingImport.text : `${current}\n\n${pendingImport.text}`;
    fieldRef.current?.setMarkdown(next);
    setPendingImport(null);
    showToast(mode === 'replace' ? 'Page content replaced.' : 'File appended to the page.', 'success');
  };

  return (
    <div className={styles.editorShell}>
      <div className={styles.toolbar}>
        {titleAdornment}
        <div className={styles.titleField}>
          <label htmlFor="page-editor-title" className="sr-only">
            Page title
          </label>
          <input
            id="page-editor-title"
            type="text"
            className={styles.titleInput}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Page title"
            autoFocus={autoFocus}
          />
        </div>

        <span
          className={`${styles.saveStatus} ${status === 'error' ? styles.saveError : ''}`}
          role="status"
          aria-live="polite"
        >
          {status === 'saving' && 'Saving…'}
          {status === 'saved' && 'Saved'}
          {status === 'error' && 'Save failed'}
        </span>
      </div>

      <MarkdownField
        ref={fieldRef}
        value={contentMd}
        onChange={setContentMd}
        ariaLabel="Page content"
        topicId={topicId}
        annotations={annotations}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              <FileUp size={13} aria-hidden="true" />
              <span>Import .md</span>
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => void handleFile(event)}
            />
          </>
        }
      />

      <Modal open={pendingImport !== null} title="Import Markdown" onClose={() => setPendingImport(null)} maxWidth="sm">
        <div className={styles.importBody}>
          <p className={styles.importText}>
            Add <strong>{pendingImport?.name}</strong> to this page. Replace overwrites the current content.
          </p>
          <div className={styles.importActions}>
            <Button variant="ghost" onClick={() => setPendingImport(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => applyImport('replace')}>
              Replace content
            </Button>
            <Button variant="primary" onClick={() => applyImport('append')}>
              Append
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
