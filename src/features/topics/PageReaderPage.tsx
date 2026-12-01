import { ArrowLeft, ArrowRight, Pencil, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import {
  canEdit,
  getEffectivePageVisibility,
} from '../../auth/permissions';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { MarkdownRenderer } from '../../components/MarkdownRenderer';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { VisibilitySelect } from '../../components/VisibilitySelect';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import { useInternalLinkResolver } from '../../hooks/useInternalLinkResolver';
import { usePageReaderData } from '../../hooks/useTopicData';
import type { Visibility } from '../../types/models';
import { formatRelativeTime } from '../../utils/dates';
import { PageNotesPanel } from './PageNotesPanel';
import { PageOutlineRail } from './PageOutlineRail';
import styles from './PageReaderPage.module.css';
import { PageSplitEditor } from './PageSplitEditor';

export function PageReaderPage() {
  const { topicId, pageId } = useParams<{ topicId: string; pageId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { effectiveViewer, currentUser, viewingAsRole } = useAuth();
  // A preview must never write data, so it can't record the preview friend's progress.
  const isPreviewingAsFriend = currentUser?.role === 'owner' && viewingAsRole === 'friend';
  const { data, loading, error, reload } = usePageReaderData(topicId, pageId);
  const { showToast } = useToast();
  const resolveInternalLink = useInternalLinkResolver(effectiveViewer);

  const [isEditing, setIsEditing] = useState(searchParams.get('edit') === '1');
  const [togglingProgress, setTogglingProgress] = useState(false);

  const topic = data?.topic ?? null;
  const page = data?.page ?? null;
  const editable = Boolean(page && canEdit(effectiveViewer, page));

  useEffect(() => {
    if (!editable && isEditing) {
      setIsEditing(false);
    }
  }, [editable, isEditing]);

  useEffect(() => {
    const wantsEdit = searchParams.get('edit') === '1';
    if (wantsEdit && editable) {
      setIsEditing(true);
    } else if (!wantsEdit) {
      setIsEditing(false);
    }
  }, [pageId, editable, searchParams]);

  if (loading && !data) {
    return (
      <div className={styles.loading} role="status">
        Loading page…
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        tone="error"
        title="Unable to load page"
        description={error}
        action={
          <Button variant="secondary" onClick={() => void reload()}>
            Retry
          </Button>
        }
      />
    );
  }

  if (!topic || !page) {
    return (
      <EmptyState
        title="Not available"
        description="This page does not exist or you do not have permission to view it."
        action={
          <Link to="/" className={styles.backLink}>
            Back to Home
          </Link>
        }
      />
    );
  }

  const pages = data?.pages ?? [];
  const completedSet = new Set(data?.completedPageIds ?? []);
  const isCompleted = completedSet.has(page.id);
  const pageNotes = data?.pageNotes ?? [];

  const currentIndex = pages.findIndex((item) => item.id === page.id);
  const prevPage = currentIndex > 0 ? pages[currentIndex - 1] : null;
  const nextPage =
    currentIndex >= 0 && currentIndex < pages.length - 1
      ? pages[currentIndex + 1]
      : null;

  const effectiveVis = getEffectivePageVisibility(page, topic);
  const parentIsStricter = editable && effectiveVis !== page.visibility;

  const toggleEditMode = (next: boolean) => {
    setIsEditing(next);
    if (next) {
      setSearchParams({ edit: '1' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const handleVisibilityChange = async (next: Visibility) => {
    try {
      await dataStore.updatePage(effectiveViewer, topic.id, page.id, {
        visibility: next,
      });
      showToast(`Page visibility set to ${next}.`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update visibility.', 'error');
    }
  };

  const handleToggleComplete = async () => {
    try {
      setTogglingProgress(true);
      const completed = await dataStore.togglePageProgress(
        effectiveViewer,
        topic.id,
        page.id,
      );
      showToast(completed ? 'Marked page as complete.' : 'Marked page as incomplete.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update progress.', 'error');
    } finally {
      setTogglingProgress(false);
    }
  };

  const handleShareClick = async () => {
    // Pages are shared only through their topic's link.
    if (effectiveVis === 'link' && topic.shareToken) {
      const shareUrl = `${window.location.origin}/s/${topic.shareToken}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Topic share link copied to clipboard.', 'success');
      } catch {
        showToast(`Share path: /s/${topic.shareToken}`, 'info');
      }
      return;
    }

    showToast(
      'Set both this topic and page to "Anyone with link" to copy a public share URL. Full Share dialog arrives in Phase 5.',
      'info',
    );
  };

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <div className={styles.topLeft}>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <Link to="/" className={styles.crumbLink}>
              Topics
            </Link>
            <span aria-hidden="true">/</span>
            <Link to={`/topics/${topic.id}`} className={styles.crumbLink}>
              {topic.name}
            </Link>
            <span aria-hidden="true">/</span>
            <span className={styles.crumbCurrent}>{page.title}</span>
          </nav>

          <div className={styles.metaRow}>
            <time dateTime={page.updatedAt} className="tabular-nums">
              Edited {formatRelativeTime(page.updatedAt)}
            </time>
            {parentIsStricter ? (
              <span className={styles.effectiveWarn}>
                Effective visibility: {effectiveVis} (parent topic is {topic.visibility})
              </span>
            ) : null}
          </div>
        </div>

        <div className={styles.topActions}>
          {editable ? (
            <VisibilitySelect
              id="page-reader-visibility"
              value={page.visibility}
              onChange={(next) => void handleVisibilityChange(next)}
              ariaLabel="Page visibility"
            />
          ) : (
            <VisibilityBadge visibility={effectiveVis} />
          )}

          {editable ? (
            <Button
              variant={isEditing ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => toggleEditMode(!isEditing)}
            >
              <Pencil size={14} aria-hidden="true" />
              <span>{isEditing ? 'Editing' : 'Edit page'}</span>
            </Button>
          ) : null}

          {editable ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleShareClick()}
            >
              <Share2 size={14} aria-hidden="true" />
              <span>Share</span>
            </Button>
          ) : null}
        </div>
      </header>

      {isEditing && editable ? (
        <PageSplitEditor
          topicId={topic.id}
          page={page}
          onDone={() => toggleEditMode(false)}
        />
      ) : (
        <div className={styles.readerGrid}>
          <PageOutlineRail
            topicId={topic.id}
            topicName={topic.name}
            pages={pages}
            currentPageId={page.id}
            completedPageIds={completedSet}
            isCurrentCompleted={isCompleted}
            togglingProgress={togglingProgress}
            onToggleComplete={isPreviewingAsFriend ? undefined : () => void handleToggleComplete()}
          />

          <article className={styles.articleCard}>
            <div className={styles.articleBody}>
              <MarkdownRenderer
                content={page.contentMd}
                emptyPlaceholder={
                  editable
                    ? 'This page is empty. Click "Edit page" to start writing in Markdown.'
                    : 'This page has no content yet.'
                }
                resolveInternalLink={resolveInternalLink}
              />
            </div>

            {prevPage || nextPage ? (
              <nav className={styles.pager} aria-label="Adjacent pages">
                {prevPage ? (
                  <Link
                    to={`/topics/${topic.id}/${prevPage.id}`}
                    className={styles.pagerCard}
                  >
                    <span className={styles.pagerDir}>
                      <ArrowLeft size={13} aria-hidden="true" />
                      <span>Previous</span>
                    </span>
                    <span className={styles.pagerTitle}>{prevPage.title}</span>
                  </Link>
                ) : (
                  <div />
                )}

                {nextPage ? (
                  <Link
                    to={`/topics/${topic.id}/${nextPage.id}`}
                    className={`${styles.pagerCard} ${styles.pagerNext}`}
                  >
                    <span className={styles.pagerDir}>
                      <span>Next</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </span>
                    <span className={styles.pagerTitle}>{nextPage.title}</span>
                  </Link>
                ) : null}
              </nav>
            ) : null}
          </article>

          <PageNotesPanel
            topicId={topic.id}
            pageId={page.id}
            pageTitle={page.title}
            notes={pageNotes}
          />
        </div>
      )}
    </div>
  );
}
