import { Check } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { MarkdownRenderer } from '../../components/MarkdownRenderer';
import { useToast } from '../../context/ToastContext';
import { saveWithDraft, takeDraft } from '../../data/drafts';
import { dataStore } from '../../data/store';
import { useInternalLinkResolver } from '../../hooks/useInternalLinkResolver';
import type { Page } from '../../types/models';
import { onPageHide } from '../../utils/pageHide';
import styles from './PageSplitEditor.module.css';

interface PageSplitEditorProps {
  topicId: string;
  page: Page;
  onDone: () => void;
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const AUTOSAVE_DEBOUNCE_MS = 650;

export function PageSplitEditor({ topicId, page, onDone }: PageSplitEditorProps) {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const resolveInternalLink = useInternalLinkResolver(effectiveViewer);

  const [title, setTitle] = useState(page.title);
  const [contentMd, setContentMd] = useState(page.contentMd);
  const [status, setStatus] = useState<SaveStatus>('saved');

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

  const handleDone = async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    await persistNow(title, contentMd);
    onDone();
  };

  return (
    <div className={styles.editorShell}>
      <div className={styles.toolbar}>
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
          />
        </div>

        <div className={styles.toolbarRight}>
          <span
            className={`${styles.saveStatus} ${status === 'error' ? styles.saveError : ''}`}
            role="status"
            aria-live="polite"
          >
            {status === 'saving' && 'Saving…'}
            {status === 'saved' && 'Saved'}
            {status === 'error' && 'Save failed'}
          </span>

          <Button variant="primary" size="sm" onClick={() => void handleDone()}>
            <Check size={14} aria-hidden="true" />
            <span>Done editing</span>
          </Button>
        </div>
      </div>

      <div className={styles.splitGrid}>
        <div className={styles.pane}>
          <div className={styles.paneHeader}>
            <label htmlFor="page-editor-markdown" className={styles.paneLabel}>
              Markdown
            </label>
            <span className={styles.paneHint}>
              Supports GFM tables, fenced code blocks, and Tip / Warning / Splunk analogy callouts
            </span>
          </div>
          <textarea
            id="page-editor-markdown"
            className={styles.textarea}
            value={contentMd}
            onChange={(event) => setContentMd(event.target.value)}
            placeholder="Write your study page in Markdown…"
            spellCheck={false}
          />
        </div>

        <div className={styles.pane}>
          <div className={styles.paneHeader}>
            <span className={styles.paneLabel}>Live preview</span>
          </div>
          <div className={styles.previewArea}>
            <MarkdownRenderer
              content={contentMd}
              emptyPlaceholder="Start typing Markdown on the left to preview it here."
              resolveInternalLink={resolveInternalLink}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
