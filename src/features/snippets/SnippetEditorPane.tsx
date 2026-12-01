import { Check, Copy, Eye, PenLine, Share2, Trash2 } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { CodeBlock } from '../../components/CodeBlock';
import { MarkdownRenderer } from '../../components/MarkdownRenderer';
import { Modal } from '../../components/Modal';
import { TagEditor } from '../../components/TagEditor';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { VisibilitySelect } from '../../components/VisibilitySelect';
import { useToast } from '../../context/ToastContext';
import { saveWithDraft, takeDraft } from '../../data/drafts';
import { dataStore } from '../../data/store';
import { useInternalLinkResolver } from '../../hooks/useInternalLinkResolver';
import type { Snippet, Topic, Visibility } from '../../types/models';
import { formatShortDate } from '../../utils/dates';
import { UNAVAILABLE_ITEM_LABEL } from '../../utils/unavailableItem';
import { onPageHide } from '../../utils/pageHide';
import {
  SNIPPET_LANGUAGES,
  getSnippetLanguageLabel,
  normalizeSnippetLanguage,
} from '../../utils/snippetLanguages';
import styles from './SnippetEditorPane.module.css';

const CodeMirrorEditor = lazy(() => import('./CodeMirrorEditor'));

interface SnippetEditorPaneProps {
  snippet: Snippet;
  topics: Topic[];
  topicsById: Map<string, Topic>;
  editable: boolean;
  onDeleted: (deletedId: string) => void;
}

type SaveStatus = 'saved' | 'saving' | 'error';

const AUTOSAVE_DEBOUNCE_MS = 650;

export function SnippetEditorPane({
  snippet,
  topics,
  topicsById,
  editable,
  onDeleted,
}: SnippetEditorPaneProps) {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const resolveInternalLink = useInternalLinkResolver(effectiveViewer);

  const [title, setTitle] = useState(snippet.title);
  const [code, setCode] = useState(snippet.code);
  const [description, setDescription] = useState(snippet.description);
  const [descMode, setDescMode] = useState<'write' | 'preview'>('write');
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [copied, setCopied] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const timerRef = useRef<number | null>(null);
  const lastSavedRef = useRef({
    id: snippet.id,
    title: snippet.title,
    code: snippet.code,
    description: snippet.description,
  });
  const draftRef = useRef({
    id: snippet.id,
    title: snippet.title,
    code: snippet.code,
    description: snippet.description,
  });
  const viewerRef = useRef(effectiveViewer);
  const editableRef = useRef(editable);
  // updatedAt of the stored snippet our edits build on; drafts made from an older one are stale.
  const baseRef = useRef(snippet.updatedAt);
  if (snippet.id === lastSavedRef.current.id && Date.parse(snippet.updatedAt) > Date.parse(baseRef.current)) {
    baseRef.current = snippet.updatedAt; // e.g. a language or tag change saved elsewhere on this screen
  }

  viewerRef.current = effectiveViewer;
  editableRef.current = editable;
  draftRef.current = { id: snippet.id, title, code, description };

  const persistDraft = useCallback(
    async (snippetId: string, nextTitle: string, nextCode: string, nextDesc: string) => {
      if (!editableRef.current) {
        return;
      }
      if (
        lastSavedRef.current.id === snippetId &&
        nextTitle === lastSavedRef.current.title &&
        nextCode === lastSavedRef.current.code &&
        nextDesc === lastSavedRef.current.description
      ) {
        return;
      }

      try {
        setStatus('saving');
        const values = { title: nextTitle, code: nextCode, description: nextDesc };
        const saved = await saveWithDraft(`snippet:${snippetId}`, values, baseRef.current, () =>
          dataStore.updateSnippet(viewerRef.current, snippetId, values),
        );
        baseRef.current = saved.updatedAt;
        lastSavedRef.current = {
          id: snippetId,
          title: nextTitle,
          code: nextCode,
          description: nextDesc,
        };
        setStatus('saved');
      } catch (err) {
        setStatus('error');
        showToast(err instanceof Error ? err.message : 'Autosave failed.', 'error');
      }
    },
    [showToast],
  );

  // Sync local state when switching snippets; flush unsaved draft for previous snippet first
  useEffect(() => {
    if (lastSavedRef.current.id !== snippet.id) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const prev = draftRef.current;
      if (
        editableRef.current &&
        prev.id === lastSavedRef.current.id &&
        (prev.title !== lastSavedRef.current.title ||
          prev.code !== lastSavedRef.current.code ||
          prev.description !== lastSavedRef.current.description)
      ) {
        const values = { title: prev.title, code: prev.code, description: prev.description };
        saveWithDraft(`snippet:${prev.id}`, values, baseRef.current, () =>
          dataStore.updateSnippet(viewerRef.current, prev.id, values),
        ).catch((err: unknown) => {
          showToast(
            err instanceof Error ? err.message : 'Your last changes could not be saved.',
            'error',
          );
        });
      }
      setTitle(snippet.title);
      setCode(snippet.code);
      setDescription(snippet.description);
      lastSavedRef.current = {
        id: snippet.id,
        title: snippet.title,
        code: snippet.code,
        description: snippet.description,
      };
      draftRef.current = {
        id: snippet.id,
        title: snippet.title,
        code: snippet.code,
        description: snippet.description,
      };
      baseRef.current = snippet.updatedAt;
      setStatus('saved');
    }
  }, [snippet.code, snippet.description, snippet.id, snippet.title, snippet.updatedAt, showToast]);

  // Bring back edits whose save never finished (tab closed mid-save, or the save failed).
  useEffect(() => {
    const draft = editableRef.current
      ? takeDraft<{ title: string; code: string; description: string }>(`snippet:${snippet.id}`, baseRef.current)
      : null;
    if (draft) {
      setTitle(draft.title);
      setCode(draft.code);
      setDescription(draft.description);
      showToast('Restored unsaved changes from your last visit.', 'info');
    }
  }, [snippet.id, showToast]);

  // Debounced autosave
  useEffect(() => {
    if (!editable) {
      return;
    }
    if (
      lastSavedRef.current.id === snippet.id &&
      title === lastSavedRef.current.title &&
      code === lastSavedRef.current.code &&
      description === lastSavedRef.current.description
    ) {
      return;
    }

    setStatus('saving');
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void persistDraft(snippet.id, title, code, description);
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [code, description, editable, persistDraft, snippet.id, title]);

  // Flush pending autosave when the page is hidden or closed, and on unmount
  useEffect(() => {
    const flushSynchronously = () => {
      if (!editableRef.current) {
        return;
      }
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const current = draftRef.current;
      if (
        current.id === lastSavedRef.current.id &&
        (current.title !== lastSavedRef.current.title ||
          current.code !== lastSavedRef.current.code ||
          current.description !== lastSavedRef.current.description)
      ) {
        lastSavedRef.current = { ...current };
        const values = { title: current.title, code: current.code, description: current.description };
        saveWithDraft(`snippet:${current.id}`, values, baseRef.current, () =>
          dataStore.updateSnippet(viewerRef.current, current.id, values),
        )
          .then((saved) => {
            if (saved.id === lastSavedRef.current.id) {
              baseRef.current = saved.updatedAt;
            }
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

    const stopListening = onPageHide(flushSynchronously);
    return () => {
      stopListening();
      flushSynchronously();
    };
  }, [showToast]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Clipboard access was blocked by the browser.', 'error');
    }
  };

  const handleLanguageChange = async (nextLanguage: string) => {
    try {
      await dataStore.updateSnippet(effectiveViewer, snippet.id, { language: nextLanguage });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update language.', 'error');
    }
  };

  const handleVisibilityChange = async (nextVisibility: Visibility) => {
    try {
      await dataStore.updateSnippet(effectiveViewer, snippet.id, { visibility: nextVisibility });
      showToast(
        nextVisibility === 'link'
          ? 'Visibility set to Anyone with link.'
          : 'Visibility updated.',
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update visibility.', 'error');
    }
  };

  const handleShareClick = async () => {
    if (snippet.visibility === 'link' && snippet.shareToken) {
      const shareUrl = `${window.location.origin}/s/${snippet.shareToken}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Share link copied to clipboard.', 'success');
      } catch {
        showToast(`Share URL: /s/${snippet.shareToken}`, 'info');
      }
      return;
    }
    showToast(
      'Set visibility to "Anyone with link" to copy a share link. Full Share dialog arrives in Phase 5.',
      'info',
    );
  };

  const handleTagsChange = async (nextTags: string[]) => {
    try {
      await dataStore.updateSnippet(effectiveViewer, snippet.id, { tags: nextTags });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update tags.', 'error');
    }
  };

  const handleTopicChange = async (nextTopicId: string) => {
    try {
      await dataStore.updateSnippet(effectiveViewer, snippet.id, {
        topicId: nextTopicId || null,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update topic.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    try {
      setDeleting(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      await dataStore.deleteSnippet(effectiveViewer, snippet.id);
      setDeleteModalOpen(false);
      showToast('Snippet deleted.', 'info');
      onDeleted(snippet.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete snippet.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const normalizedLang = normalizeSnippetLanguage(snippet.language);
  const linkedTopic = snippet.topicId ? topicsById.get(snippet.topicId) : undefined;

  if (!editable) {
    return (
      <article className={styles.readShell}>
        <header className={styles.readHeader}>
          <div className={styles.readTitleRow}>
            <h1 className={styles.readTitle}>{snippet.title}</h1>
            <div className={styles.readBadges}>
              <span className={styles.langTag}>{getSnippetLanguageLabel(snippet.language)}</span>
              <VisibilityBadge visibility={snippet.visibility} />
            </div>
          </div>

          <div className={styles.readMetaRow}>
            <span>Updated {formatShortDate(snippet.updatedAt)}</span>
            {snippet.topicId ? (
              <>
                <span aria-hidden="true">·</span>
                {linkedTopic ? (
                  <Link to={`/topics/${linkedTopic.id}`} className={styles.metaLink}>
                    {linkedTopic.name}
                  </Link>
                ) : (
                  <span>{UNAVAILABLE_ITEM_LABEL}</span>
                )}
              </>
            ) : null}
          </div>

          {snippet.tags.length > 0 ? (
            <div className={styles.readTags}>
              <TagEditor id={`snippet-tags-ro-${snippet.id}`} tags={snippet.tags} editable={false} />
            </div>
          ) : null}
        </header>

        <CodeBlock code={snippet.code} language={snippet.language} />

        {snippet.description.trim() ? (
          <section className={styles.readDescription} aria-label="Snippet description">
            <h2 className={styles.sectionHeading}>Notes</h2>
            <MarkdownRenderer
              content={snippet.description}
              resolveInternalLink={resolveInternalLink}
            />
          </section>
        ) : null}
      </article>
    );
  }

  return (
    <div className={styles.editorShell}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <label htmlFor={`snippet-title-${snippet.id}`} className="sr-only">
            Snippet title
          </label>
          <input
            id={`snippet-title-${snippet.id}`}
            type="text"
            className={styles.titleInput}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Untitled snippet"
          />

          <div className={styles.headerActions}>
            <span
              className={`${styles.saveStatus} ${status === 'error' ? styles.saveError : ''}`}
              role="status"
              aria-live="polite"
            >
              {status === 'saving' && 'Saving…'}
              {status === 'saved' && 'Saved'}
              {status === 'error' && 'Save failed'}
            </span>

            <Button size="sm" variant="secondary" onClick={() => void handleCopyCode()}>
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </Button>

            <VisibilitySelect
              id={`snippet-visibility-${snippet.id}`}
              value={snippet.visibility}
              onChange={(next) => void handleVisibilityChange(next)}
              ariaLabel="Snippet visibility"
            />

            <Button size="sm" variant="secondary" onClick={() => void handleShareClick()}>
              <Share2 size={14} aria-hidden="true" />
              <span>Share</span>
            </Button>

            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDeleteModalOpen(true)}
              aria-label="Delete snippet"
            >
              <Trash2 size={14} aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className={styles.metaRow}>
          <TagEditor
            id={`snippet-tags-${snippet.id}`}
            tags={snippet.tags}
            editable
            onChange={(next) => void handleTagsChange(next)}
          />

          <div className={styles.selectors}>
            <label htmlFor={`snippet-lang-${snippet.id}`} className="sr-only">
              Language
            </label>
            <select
              id={`snippet-lang-${snippet.id}`}
              className={styles.select}
              value={normalizedLang}
              onChange={(event) => void handleLanguageChange(event.target.value)}
            >
              {SNIPPET_LANGUAGES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <label htmlFor={`snippet-topic-${snippet.id}`} className="sr-only">
              Linked topic
            </label>
            <select
              id={`snippet-topic-${snippet.id}`}
              className={styles.select}
              value={snippet.topicId ?? ''}
              onChange={(event) => void handleTopicChange(event.target.value)}
            >
              <option value="">No topic</option>
              {topics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      <section className={styles.codeSection} aria-label="Snippet code">
        <div className={styles.codeBar}>
          <span className={styles.codeBarLabel}>{getSnippetLanguageLabel(normalizedLang)}</span>
          {normalizedLang === 'spl' ? (
            <span className={styles.codeBarHint}>Plain-text mode for Splunk SPL</span>
          ) : null}
        </div>
        <Suspense
          fallback={
            <div className={styles.editorLoading} role="status">
              Loading code editor…
            </div>
          }
        >
          <CodeMirrorEditor
            value={code}
            language={normalizedLang}
            onChange={setCode}
            ariaLabel={`${title || 'Snippet'} code editor`}
          />
        </Suspense>
      </section>

      <section className={styles.descSection} aria-label="Snippet description">
        <div className={styles.descHeader}>
          <label htmlFor={`snippet-desc-${snippet.id}`} className={styles.sectionHeading}>
            Description & usage notes
          </label>
          <div className={styles.descToggle} role="group" aria-label="Description mode">
            <button
              type="button"
              className={`${styles.toggleBtn} ${descMode === 'write' ? styles.toggleActive : ''}`}
              onClick={() => setDescMode('write')}
              aria-pressed={descMode === 'write'}
            >
              <PenLine size={13} aria-hidden="true" />
              <span>Write</span>
            </button>
            <button
              type="button"
              className={`${styles.toggleBtn} ${descMode === 'preview' ? styles.toggleActive : ''}`}
              onClick={() => setDescMode('preview')}
              aria-pressed={descMode === 'preview'}
            >
              <Eye size={13} aria-hidden="true" />
              <span>Preview</span>
            </button>
          </div>
        </div>

        {descMode === 'write' ? (
          <textarea
            id={`snippet-desc-${snippet.id}`}
            className={styles.descTextarea}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Add context, prerequisites, or expected output in Markdown…"
            rows={4}
          />
        ) : (
          <div className={styles.descPreview}>
            <MarkdownRenderer
              content={description}
              emptyPlaceholder="No description added yet."
              resolveInternalLink={resolveInternalLink}
            />
          </div>
        )}
      </section>

      <Modal
        open={deleteModalOpen}
        title="Delete snippet?"
        onClose={() => setDeleteModalOpen(false)}
        maxWidth="sm"
      >
        <div className={styles.confirmBody}>
          <p className={styles.confirmText}>
            Delete <strong>{snippet.title}</strong>? This permanently removes the snippet from your
            workspace.
          </p>
          <div className={styles.confirmActions}>
            <Button variant="ghost" onClick={() => setDeleteModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting ? 'Deleting…' : 'Delete snippet'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
