import {
  Bold,
  CheckSquare,
  Code,
  Columns2,
  Eye,
  Heading2,
  Image as ImageIcon,
  Italic,
  PenLine,
  PenTool,
  Share2,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { MarkdownRenderer } from '../../components/MarkdownRenderer';
import { Modal } from '../../components/Modal';
import { TagEditor } from '../../components/TagEditor';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { VisibilitySelect } from '../../components/VisibilitySelect';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import { useInternalLinkResolver } from '../../hooks/useInternalLinkResolver';
import type { Note, Page, Topic, Visibility, Whiteboard } from '../../types/models';
import { formatShortDate } from '../../utils/dates';
import { UNAVAILABLE_ITEM_LABEL } from '../../utils/unavailableItem';
import { toggleTaskAtLine } from '../../utils/markdownChecklist';
import {
  applyInlineWrap,
  applyLinePrefix,
  insertCodeBlock,
  insertMarkdownText,
} from '../../utils/markdownToolbar';
import type { TextEditResult } from '../../utils/markdownToolbar';
import { normalizeSnippetLanguage } from '../../utils/snippetLanguages';
import { NoteInsertImageModal } from './NoteInsertImageModal';
import { NoteLinkWhiteboardModal } from './NoteLinkWhiteboardModal';
import styles from './NoteEditorPane.module.css';

interface NoteEditorPaneProps {
  note: Note;
  topics: Topic[];
  topicsById: Map<string, Topic>;
  pagesByTopicId: Map<string, Page[]>;
  pagesById: Map<string, Page>;
  whiteboards: Whiteboard[];
  editable: boolean;
  onDeleted: (deletedId: string) => void;
}

type EditorViewMode = 'write' | 'split' | 'preview';
type SaveStatus = 'saved' | 'saving' | 'error';

const AUTOSAVE_DEBOUNCE_MS = 650;

function getDefaultViewMode(): EditorViewMode {
  if (typeof window !== 'undefined' && window.innerWidth >= 960) {
    return 'split';
  }
  return 'write';
}

export function NoteEditorPane({
  note,
  topics,
  topicsById,
  pagesByTopicId,
  pagesById,
  whiteboards,
  editable,
  onDeleted,
}: NoteEditorPaneProps) {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const resolveInternalLink = useInternalLinkResolver(effectiveViewer);

  const [title, setTitle] = useState(note.title);
  const [contentMd, setContentMd] = useState(note.contentMd);
  const [viewMode, setViewMode] = useState<EditorViewMode>(getDefaultViewMode);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [boardModalOpen, setBoardModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const timerRef = useRef<number | null>(null);
  const lastSavedRef = useRef({ id: note.id, title: note.title, contentMd: note.contentMd });
  const draftRef = useRef({ id: note.id, title: note.title, contentMd: note.contentMd });
  const viewerRef = useRef(effectiveViewer);
  const editableRef = useRef(editable);

  viewerRef.current = effectiveViewer;
  editableRef.current = editable;
  draftRef.current = { id: note.id, title, contentMd };

  const persistDraft = useCallback(
    async (noteId: string, nextTitle: string, nextContent: string) => {
      if (!editableRef.current) {
        return;
      }
      if (
        lastSavedRef.current.id === noteId &&
        nextTitle === lastSavedRef.current.title &&
        nextContent === lastSavedRef.current.contentMd
      ) {
        return;
      }

      try {
        setStatus('saving');
        await dataStore.updateNote(viewerRef.current, noteId, {
          title: nextTitle,
          contentMd: nextContent,
        });
        lastSavedRef.current = { id: noteId, title: nextTitle, contentMd: nextContent };
        setStatus('saved');
      } catch (err) {
        setStatus('error');
        showToast(err instanceof Error ? err.message : 'Autosave failed.', 'error');
      }
    },
    [showToast],
  );

  // Sync local state when switching to a different note; flush any pending draft for the previous note first
  useEffect(() => {
    if (lastSavedRef.current.id !== note.id) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const prev = draftRef.current;
      if (
        editableRef.current &&
        prev.id === lastSavedRef.current.id &&
        (prev.title !== lastSavedRef.current.title ||
          prev.contentMd !== lastSavedRef.current.contentMd)
      ) {
        dataStore.updateNote(viewerRef.current, prev.id, {
          title: prev.title,
          contentMd: prev.contentMd,
        }).catch((err: unknown) => {
          showToast(
            err instanceof Error ? err.message : 'Your last changes could not be saved.',
            'error',
          );
        });
      }
      setTitle(note.title);
      setContentMd(note.contentMd);
      lastSavedRef.current = { id: note.id, title: note.title, contentMd: note.contentMd };
      draftRef.current = { id: note.id, title: note.title, contentMd: note.contentMd };
      setStatus('saved');
    }
  }, [note.id, note.title, note.contentMd, showToast]);

  // Debounced autosave for title and Markdown content
  useEffect(() => {
    if (!editable) {
      return;
    }
    if (
      lastSavedRef.current.id === note.id &&
      title === lastSavedRef.current.title &&
      contentMd === lastSavedRef.current.contentMd
    ) {
      return;
    }

    setStatus('saving');
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void persistDraft(note.id, title, contentMd);
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [contentMd, editable, note.id, persistDraft, title]);

  // Flush pending autosave on beforeunload and on unmount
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
          current.contentMd !== lastSavedRef.current.contentMd)
      ) {
        lastSavedRef.current = { ...current };
        dataStore.updateNote(viewerRef.current, current.id, {
          title: current.title,
          contentMd: current.contentMd,
        }).catch((err: unknown) => {
          showToast(
            err instanceof Error ? err.message : 'Your last changes could not be saved.',
            'error',
          );
        });
      }
    };

    window.addEventListener('beforeunload', flushSynchronously);
    return () => {
      window.removeEventListener('beforeunload', flushSynchronously);
      flushSynchronously();
    };
  }, [showToast]);

  const applyTextareaEdit = (transform: (value: string, start: number, end: number) => TextEditResult) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : contentMd.length;
    const end = el ? el.selectionEnd : contentMd.length;
    const result = transform(contentMd, start, end);
    setContentMd(result.nextValue);

    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(result.selectionStart, result.selectionEnd);
      }
    });
  };

  const handleToggleTaskLine = useCallback((lineNumber: number) => {
    setContentMd((current) => toggleTaskAtLine(current, lineNumber));
  }, []);

  const handleSaveAsSnippet = useCallback(
    async (code: string, rawLanguage: string) => {
      if (!editable) {
        return;
      }
      try {
        const normalizedLang = normalizeSnippetLanguage(rawLanguage);
        const trimmedCode = code.replace(/\n$/, '');
        const baseTitle = title.trim() || 'Note';
        const created = await dataStore.createSnippet(effectiveViewer, {
          title: `${baseTitle} (${normalizedLang})`,
          language: normalizedLang,
          code: trimmedCode,
          tags: note.tags,
          topicId: note.topicId,
          visibility: 'private',
        });

        showToast('Saved as private snippet.', 'success', {
          label: 'View snippet',
          onClick: () => navigate(`/snippets/${created.id}`),
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not save snippet.', 'error');
      }
    },
    [editable, effectiveViewer, navigate, note.tags, note.topicId, showToast, title],
  );

  const handleVisibilityChange = async (nextVisibility: Visibility) => {
    try {
      await dataStore.updateNote(effectiveViewer, note.id, { visibility: nextVisibility });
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
    if (note.visibility === 'link' && note.shareToken) {
      const shareUrl = `${window.location.origin}/s/${note.shareToken}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Share link copied to clipboard.', 'success');
      } catch {
        showToast(`Share URL: /s/${note.shareToken}`, 'info');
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
      await dataStore.updateNote(effectiveViewer, note.id, { tags: nextTags });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update tags.', 'error');
    }
  };

  const handleTopicChange = async (nextTopicId: string) => {
    try {
      await dataStore.updateNote(effectiveViewer, note.id, {
        topicId: nextTopicId || null,
        pageId: null,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update linked topic.', 'error');
    }
  };

  const handlePageChange = async (nextPageId: string) => {
    try {
      await dataStore.updateNote(effectiveViewer, note.id, {
        pageId: nextPageId || null,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update linked page.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    try {
      setDeleting(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      await dataStore.deleteNote(effectiveViewer, note.id);
      setDeleteModalOpen(false);
      showToast('Note deleted.', 'info');
      onDeleted(note.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete note.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const linkedTopic = note.topicId ? topicsById.get(note.topicId) : undefined;
  const linkedPage = note.pageId ? pagesById.get(note.pageId) : undefined;
  const availablePages = note.topicId ? pagesByTopicId.get(note.topicId) ?? [] : [];

  if (!editable) {
    return (
      <article className={styles.readShell}>
        <header className={styles.readHeader}>
          <div className={styles.readTitleRow}>
            <h1 className={styles.readTitle}>{note.title}</h1>
            <VisibilityBadge visibility={note.visibility} />
          </div>

          <div className={styles.readMetaRow}>
            <span className={styles.metaText}>Updated {formatShortDate(note.updatedAt)}</span>
            {note.topicId ? (
              <>
                <span className={styles.metaSep} aria-hidden="true">
                  ·
                </span>
                {linkedTopic ? (
                  <Link to={`/topics/${linkedTopic.id}`} className={styles.metaLink}>
                    {linkedTopic.name}
                  </Link>
                ) : (
                  <span>{UNAVAILABLE_ITEM_LABEL}</span>
                )}
              </>
            ) : null}
            {note.pageId ? (
              <>
                <span className={styles.metaSep} aria-hidden="true">
                  /
                </span>
                {linkedPage ? (
                  <Link
                    to={`/topics/${linkedPage.topicId}/${linkedPage.id}`}
                    className={styles.metaLink}
                  >
                    {linkedPage.title}
                  </Link>
                ) : (
                  <span>{UNAVAILABLE_ITEM_LABEL}</span>
                )}
              </>
            ) : null}
          </div>

          {note.tags.length > 0 ? (
            <div className={styles.readTags}>
              <TagEditor id={`note-tags-ro-${note.id}`} tags={note.tags} editable={false} />
            </div>
          ) : null}
        </header>

        <div className={styles.readBody}>
          <MarkdownRenderer
            content={note.contentMd}
            emptyPlaceholder="This note has no content yet."
            resolveInternalLink={resolveInternalLink}
          />
        </div>
      </article>
    );
  }

  return (
    <div className={styles.editorShell}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <label htmlFor={`note-title-${note.id}`} className="sr-only">
            Note title
          </label>
          <input
            id={`note-title-${note.id}`}
            type="text"
            className={styles.titleInput}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Untitled note"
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

            <VisibilitySelect
              id={`note-visibility-${note.id}`}
              value={note.visibility}
              onChange={(next) => void handleVisibilityChange(next)}
              ariaLabel="Note visibility"
            />

            <Button size="sm" variant="secondary" onClick={() => void handleShareClick()}>
              <Share2 size={14} aria-hidden="true" />
              <span>Share</span>
            </Button>

            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDeleteModalOpen(true)}
              aria-label="Delete note"
            >
              <Trash2 size={14} aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className={styles.metaRow}>
          <TagEditor
            id={`note-tags-${note.id}`}
            tags={note.tags}
            editable
            onChange={(next) => void handleTagsChange(next)}
          />

          <div className={styles.linkSelectors}>
            <label htmlFor={`note-topic-${note.id}`} className="sr-only">
              Linked topic
            </label>
            <select
              id={`note-topic-${note.id}`}
              className={styles.select}
              value={note.topicId ?? ''}
              onChange={(event) => void handleTopicChange(event.target.value)}
            >
              <option value="">No topic</option>
              {topics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.name}
                </option>
              ))}
            </select>

            <label htmlFor={`note-page-${note.id}`} className="sr-only">
              Linked page
            </label>
            <select
              id={`note-page-${note.id}`}
              className={styles.select}
              value={note.pageId ?? ''}
              disabled={!note.topicId}
              onChange={(event) => void handlePageChange(event.target.value)}
            >
              <option value="">No page</option>
              {availablePages.map((page) => (
                <option key={page.id} value={page.id}>
                  {page.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      <div className={styles.toolbarRow}>
        <div className={styles.formatGroup} role="toolbar" aria-label="Markdown formatting">
          <button
            type="button"
            className={styles.toolButton}
            disabled={viewMode === 'preview'}
            onClick={() =>
              applyTextareaEdit((v, s, e) => applyLinePrefix(v, s, e, '## ', 'Section heading'))
            }
            aria-label="Insert heading"
            title="Heading (## )"
          >
            <Heading2 size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.toolButton}
            disabled={viewMode === 'preview'}
            onClick={() =>
              applyTextareaEdit((v, s, e) => applyInlineWrap(v, s, e, '**', '**', 'bold text'))
            }
            aria-label="Bold"
            title="Bold (**text**)"
          >
            <Bold size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.toolButton}
            disabled={viewMode === 'preview'}
            onClick={() =>
              applyTextareaEdit((v, s, e) => applyInlineWrap(v, s, e, '*', '*', 'italic text'))
            }
            aria-label="Italic"
            title="Italic (*text*)"
          >
            <Italic size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.toolButton}
            disabled={viewMode === 'preview'}
            onClick={() =>
              applyTextareaEdit((v, s, e) => applyLinePrefix(v, s, e, '- [ ] ', 'Task item'))
            }
            aria-label="Checklist item"
            title="Checklist (- [ ] )"
          >
            <CheckSquare size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.toolButton}
            disabled={viewMode === 'preview'}
            onClick={() => applyTextareaEdit((v, s, e) => insertCodeBlock(v, s, e, 'bash'))}
            aria-label="Code block"
            title="Code block"
          >
            <Code size={15} aria-hidden="true" />
          </button>
          <span className={styles.toolDivider} aria-hidden="true" />
          <button
            type="button"
            className={styles.toolButton}
            disabled={viewMode === 'preview'}
            onClick={() => setImageModalOpen(true)}
            aria-label="Insert image by URL"
            title="Image by URL"
          >
            <ImageIcon size={15} aria-hidden="true" />
            <span className={styles.toolLabel}>Image</span>
          </button>
          <button
            type="button"
            className={styles.toolButton}
            disabled={viewMode === 'preview'}
            onClick={() => setBoardModalOpen(true)}
            aria-label="Link whiteboard"
            title="Link whiteboard"
          >
            <PenTool size={15} aria-hidden="true" />
            <span className={styles.toolLabel}>Board</span>
          </button>
        </div>

        <div className={styles.viewSwitcher} role="group" aria-label="Editor layout">
          <button
            type="button"
            className={`${styles.viewButton} ${viewMode === 'write' ? styles.viewActive : ''}`}
            onClick={() => setViewMode('write')}
            aria-pressed={viewMode === 'write'}
          >
            <PenLine size={13} aria-hidden="true" />
            <span>Write</span>
          </button>
          <button
            type="button"
            className={`${styles.viewButton} ${viewMode === 'split' ? styles.viewActive : ''}`}
            onClick={() => setViewMode('split')}
            aria-pressed={viewMode === 'split'}
          >
            <Columns2 size={13} aria-hidden="true" />
            <span>Split</span>
          </button>
          <button
            type="button"
            className={`${styles.viewButton} ${viewMode === 'preview' ? styles.viewActive : ''}`}
            onClick={() => setViewMode('preview')}
            aria-pressed={viewMode === 'preview'}
          >
            <Eye size={13} aria-hidden="true" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      <div
        className={`${styles.workspace} ${
          viewMode === 'split' ? styles.workspaceSplit : styles.workspaceSingle
        }`}
      >
        {viewMode !== 'preview' ? (
          <div className={styles.writePane}>
            <label htmlFor={`note-md-${note.id}`} className="sr-only">
              Note Markdown content
            </label>
            <textarea
              ref={textareaRef}
              id={`note-md-${note.id}`}
              className={styles.textarea}
              value={contentMd}
              onChange={(event) => setContentMd(event.target.value)}
              placeholder="Write your study note in Markdown… Supports checklists (- [ ]), code blocks, tables, and callouts."
              spellCheck={false}
            />
          </div>
        ) : null}

        {viewMode !== 'write' ? (
          <div className={styles.previewPane}>
            <MarkdownRenderer
              content={contentMd}
              emptyPlaceholder="Start writing Markdown to see the live preview here."
              onToggleTaskLine={handleToggleTaskLine}
              onSaveAsSnippet={(code, lang) => void handleSaveAsSnippet(code, lang)}
              resolveInternalLink={resolveInternalLink}
            />
          </div>
        ) : null}
      </div>

      <NoteInsertImageModal
        open={imageModalOpen}
        onClose={() => setImageModalOpen(false)}
        onInsert={(markdown) =>
          applyTextareaEdit((v, s, e) => insertMarkdownText(v, s, e, markdown))
        }
      />

      <NoteLinkWhiteboardModal
        open={boardModalOpen}
        whiteboards={whiteboards}
        onClose={() => setBoardModalOpen(false)}
        onSelect={(board) => {
          const safeTitle = board.title.replace(/[\[\]]/g, '');
          applyTextareaEdit((v, s, e) =>
            insertMarkdownText(v, s, e, `[${safeTitle}](/boards/${board.id})`),
          );
        }}
      />

      <Modal
        open={deleteModalOpen}
        title="Delete note?"
        onClose={() => setDeleteModalOpen(false)}
        maxWidth="sm"
      >
        <div className={styles.confirmBody}>
          <p className={styles.confirmText}>
            Delete <strong>{note.title}</strong>? This removes the note permanently from your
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
              {deleting ? 'Deleting…' : 'Delete note'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
