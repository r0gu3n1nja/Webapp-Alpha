import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Circle,
  FilePlus2,
  FileUp,
  Pencil,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import {
  canEdit,
  getEffectivePageVisibility,
} from '../../auth/permissions';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { EmptyState } from '../../components/EmptyState';
import { Modal } from '../../components/Modal';
import { TopicIcon } from '../../components/TopicIcon';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { VisibilitySelect } from '../../components/VisibilitySelect';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import { useTopicDetail } from '../../hooks/useTopicData';
import type { Page, Visibility } from '../../types/models';
import { formatRelativeTime } from '../../utils/dates';
import { EditTopicModal } from './EditTopicModal';
import { MarkdownImportModal } from './MarkdownImportModal';
import styles from './TopicOverviewPage.module.css';

export function TopicOverviewPage() {
  const { topicId } = useParams<{ topicId: string }>();
  const { effectiveViewer } = useAuth();
  const { data, loading, error, reload } = useTopicDetail(topicId);
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [editTopicOpen, setEditTopicOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTopicOpen, setDeleteTopicOpen] = useState(false);
  const [pageToDelete, setPageToDelete] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading && !data) {
    return (
      <div className={styles.loading} role="status">
        Loading topic…
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        tone="error"
        title="Unable to load topic"
        description={error}
        action={
          <Button variant="secondary" onClick={() => void reload()}>
            Retry
          </Button>
        }
      />
    );
  }

  const topic = data?.topic ?? null;
  if (!topic) {
    return (
      <EmptyState
        title="Not available"
        description="This topic does not exist or you do not have permission to view it."
        action={
          <Link to="/" className={styles.backLink}>
            Back to library
          </Link>
        }
      />
    );
  }

  const pages = data?.pages ?? [];
  const completedSet = new Set(data?.completedPageIds ?? []);
  const trackedPages = pages.filter((page) => page.format !== 'html'); // HTML documents have no progress
  const completedCount = trackedPages.filter((page) => completedSet.has(page.id)).length;
  const percent = trackedPages.length > 0 ? Math.round((completedCount / trackedPages.length) * 100) : 0;
  const editable = canEdit(effectiveViewer, topic);

  const handleVisibilityChange = async (next: Visibility) => {
    try {
      await dataStore.updateTopic(effectiveViewer, topic.id, { visibility: next });
      showToast(`Topic visibility set to ${next}.`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update visibility.', 'error');
    }
  };

  const handleAddPage = async () => {
    try {
      setBusy(true);
      const created = await dataStore.createPage(effectiveViewer, {
        topicId: topic.id,
        title: 'Untitled page',
      });
      navigate(`/topics/${topic.id}/${created.id}?edit=1`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create page.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMovePage = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= pages.length) {
      return;
    }
    const reordered = [...pages];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    try {
      await dataStore.reorderPages(
        effectiveViewer,
        topic.id,
        reordered.map((item) => item.id),
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to reorder pages.', 'error');
    }
  };

  const handleConfirmDeleteTopic = async () => {
    try {
      setBusy(true);
      await dataStore.deleteTopic(effectiveViewer, topic.id);
      showToast(`Deleted topic "${topic.name}".`, 'info');
      navigate('/');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete topic.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeletePage = async () => {
    if (!pageToDelete) {
      return;
    }
    try {
      setBusy(true);
      await dataStore.deletePage(effectiveViewer, topic.id, pageToDelete.id);
      showToast(`Deleted page "${pageToDelete.title}".`, 'info');
      setPageToDelete(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete page.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <Link to="/" className={styles.crumbLink}>
          Library
        </Link>
        <span aria-hidden="true">/</span>
        <span className={styles.crumbCurrent}>{topic.name}</span>
      </nav>

      <header className={styles.heroCard}>
        <div className={styles.heroTop}>
          <div className={styles.titleBlock}>
            <span
              className={styles.iconFrame}
              style={{ color: topic.color }}
              aria-hidden="true"
            >
              <TopicIcon icon={topic.icon} topicName={topic.name} size={20} />
            </span>
            <div className={styles.titleText}>
              <h1 className={styles.heading}>{topic.name}</h1>
              {topic.description ? (
                <p className={styles.description}>{topic.description}</p>
              ) : null}
            </div>
          </div>

          <div className={styles.headerMeta}>
            {editable ? (
              <VisibilitySelect
                id="topic-overview-visibility"
                value={topic.visibility}
                onChange={(next) => void handleVisibilityChange(next)}
                ariaLabel="Topic visibility"
              />
            ) : (
              <VisibilityBadge visibility={topic.visibility} />
            )}

            {editable ? (
              <div className={styles.ownerTools}>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setEditTopicOpen(true)}
                >
                  <Pencil size={14} aria-hidden="true" />
                  <span>Edit</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleteTopicOpen(true)}
                  aria-label="Delete topic"
                >
                  <Trash2 size={14} aria-hidden="true" />
                </Button>
              </div>
            ) : null}
          </div>
        </div>

        <div className={styles.progressRow}>
          <div className={styles.progressLabels}>
            <span className="tabular-nums">
              {completedCount} of {trackedPages.length}{' '}
              {trackedPages.length === 1 ? 'page' : 'pages'} completed
            </span>
            <span className="tabular-nums">{percent}%</span>
          </div>
          <div
            className={styles.track}
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${topic.name} completion`}
          >
            <div
              className={styles.fill}
              style={{ width: `${percent}%`, backgroundColor: topic.color }}
            />
          </div>
        </div>

        {editable ? (
          <div className={styles.actionBar}>
            <Button
              variant="primary"
              onClick={() => void handleAddPage()}
              disabled={busy}
            >
              <FilePlus2 size={15} aria-hidden="true" />
              <span>New page</span>
            </Button>
            <Button
              variant="secondary"
              onClick={() => setImportOpen(true)}
              disabled={busy}
            >
              <FileUp size={15} aria-hidden="true" />
              <span>Import Markdown</span>
            </Button>
            <ButtonLink to={`/upload?topic=${topic.id}`}>
              <Upload size={15} aria-hidden="true" />
              <span>Upload</span>
            </ButtonLink>
          </div>
        ) : null}
      </header>

      <section className={styles.listSection} aria-labelledby="topic-pages-heading">
        <div className={styles.listHeader}>
          <h2 id="topic-pages-heading" className={styles.listTitle}>
            Pages
          </h2>
          <span className={`${styles.pageCount} tabular-nums`}>
            {pages.length} {pages.length === 1 ? 'page' : 'pages'}
          </span>
        </div>

        {pages.length === 0 ? (
          <EmptyState
            title="No pages in this topic yet"
            description={
              editable
                ? 'Create your first page or import a Markdown document split by ## headings.'
                : 'No shared pages are available in this topic yet.'
            }
            action={
              editable ? (
                <div className={styles.emptyActions}>
                  <Button variant="primary" onClick={() => void handleAddPage()}>
                    New page
                  </Button>
                  <Button variant="secondary" onClick={() => setImportOpen(true)}>
                    Import Markdown
                  </Button>
                  <ButtonLink to={`/upload?topic=${topic.id}`}>Upload</ButtonLink>
                </div>
              ) : undefined
            }
          />
        ) : (
          <ol className={styles.pageList}>
            {pages.map((page, index) => {
              const isCompleted = completedSet.has(page.id);
              const effectiveVis = getEffectivePageVisibility(page, topic);
              const inheritedStricter = editable && effectiveVis !== page.visibility;

              return (
                <li key={page.id} className={styles.pageRow}>
                  <Link
                    to={`/topics/${topic.id}/${page.id}`}
                    className={styles.pageRowLink}
                  >
                    <span className={`${styles.pageIndex} tabular-nums`}>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    {page.format === 'html' ? (
                      <span className={styles.statusNone} />
                    ) : (
                      <span
                        className={isCompleted ? styles.statusDone : styles.statusTodo}
                        aria-label={isCompleted ? 'Completed' : 'Not completed'}
                      >
                        {isCompleted ? (
                          <CheckCircle2 size={16} aria-hidden="true" />
                        ) : (
                          <Circle size={16} aria-hidden="true" />
                        )}
                      </span>
                    )}
                    <div className={styles.pageInfo}>
                      <span className={styles.pageTitle}>{page.title}</span>
                      <span className={styles.pageSubmeta}>
                        <VisibilityBadge visibility={effectiveVis} />
                        {inheritedStricter ? (
                          <span className={styles.inheritedHint}>
                            (parent topic is {topic.visibility})
                          </span>
                        ) : null}
                        {page.format === 'html' ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>HTML</span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <time dateTime={page.updatedAt} className="tabular-nums">
                          Edited {formatRelativeTime(page.updatedAt)}
                        </time>
                      </span>
                    </div>
                  </Link>

                  {editable ? (
                    <div className={styles.rowActions}>
                      <button
                        type="button"
                        className={styles.iconAction}
                        disabled={index === 0}
                        onClick={() => void handleMovePage(index, -1)}
                        aria-label={`Move ${page.title} up`}
                      >
                        <ArrowUp size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={styles.iconAction}
                        disabled={index === pages.length - 1}
                        onClick={() => void handleMovePage(index, 1)}
                        aria-label={`Move ${page.title} down`}
                      >
                        <ArrowDown size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconAction} ${styles.iconActionDanger}`}
                        onClick={() => setPageToDelete(page)}
                        aria-label={`Delete ${page.title}`}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {editable ? (
        <>
          <EditTopicModal
            open={editTopicOpen}
            topic={topic}
            onClose={() => setEditTopicOpen(false)}
          />
          <MarkdownImportModal
            open={importOpen}
            topicId={topic.id}
            existingPageCount={pages.filter((page) => page.format === 'markdown').length}
            onClose={() => setImportOpen(false)}
          />

          <Modal
            open={deleteTopicOpen}
            title="Delete topic?"
            onClose={() => {
              if (!busy) {
                setDeleteTopicOpen(false);
              }
            }}
            maxWidth="sm"
          >
            <div className={styles.confirmBody}>
              <p className={styles.confirmText}>
                Deleting <strong>{topic.name}</strong> permanently removes all{' '}
                {pages.length} {pages.length === 1 ? 'page' : 'pages'} inside it.
                Linked notes and snippets will be kept without a topic link.
              </p>
              <div className={styles.confirmActions}>
                <Button
                  variant="ghost"
                  onClick={() => setDeleteTopicOpen(false)}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  onClick={() => void handleConfirmDeleteTopic()}
                  disabled={busy}
                >
                  {busy ? 'Deleting…' : 'Delete topic'}
                </Button>
              </div>
            </div>
          </Modal>

          <Modal
            open={pageToDelete !== null}
            title="Delete page?"
            onClose={() => {
              if (!busy) {
                setPageToDelete(null);
              }
            }}
            maxWidth="sm"
          >
            <div className={styles.confirmBody}>
              <p className={styles.confirmText}>
                Delete <strong>{pageToDelete?.title}</strong>? This cannot be undone.
              </p>
              <div className={styles.confirmActions}>
                <Button
                  variant="ghost"
                  onClick={() => setPageToDelete(null)}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  onClick={() => void handleConfirmDeletePage()}
                  disabled={busy}
                >
                  {busy ? 'Deleting…' : 'Delete page'}
                </Button>
              </div>
            </div>
          </Modal>
        </>
      ) : null}
    </div>
  );
}
