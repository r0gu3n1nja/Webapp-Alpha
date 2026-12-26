import { ArrowLeft, ArrowRight, CheckCircle2, Circle, MessageSquare, Share2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import { HtmlDocumentPage } from './HtmlDocumentPage';
import { useInlineNotes } from './InlineNotes';
import { NOTES_DRAWER_ID, PageNotesPanel } from './PageNotesPanel';
import { PageSwitcher } from './PageSwitcher';
import styles from './PageReaderPage.module.css';
import { PageInlineEditor } from './PageInlineEditor';

const NARROW = '(max-width: 1120px)';

export function PageReaderPage() {
  const { topicId, pageId } = useParams<{ topicId: string; pageId: string }>();
  const [searchParams] = useSearchParams();
  const { effectiveViewer } = useAuth();
  const { data, loading, error, reload } = usePageReaderData(topicId, pageId);
  const { showToast } = useToast();
  const resolveInternalLink = useInternalLinkResolver(effectiveViewer);

  const [togglingProgress, setTogglingProgress] = useState(false);

  const topic = data?.topic ?? null;
  const page = data?.page ?? null;
  const editable = Boolean(page && canEdit(effectiveViewer, page));
  const inlineNotes = useInlineNotes({
    topicId: topic?.id ?? '',
    pageId: page?.id ?? '',
    pageTitle: page?.title ?? '',
    notes: data?.pageNotes ?? [],
  });

  const loadedPageId = page?.id;
  useEffect(() => {
    if (loadedPageId) {
      // Only decides what "Continue reading" shows, so a failure is not worth a message.
      dataStore.saveLastDocumentId(loadedPageId).catch(() => undefined);
    }
  }, [loadedPageId]);

  // Narrow screens show the drawer over the page; there it starts closed and isn't remembered.
  const [overlay, setOverlay] = useState(() => window.matchMedia(NARROW).matches);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const query = window.matchMedia(NARROW);
    const onChange = () => setOverlay(query.matches);
    query.addEventListener('change', onChange);
    let active = true;
    if (!query.matches) {
      dataStore
        .getNotesDrawerOpen()
        .then((open) => active && setDrawerOpen(open))
        .catch(() => undefined);
    }
    return () => {
      active = false;
      query.removeEventListener('change', onChange);
    };
  }, []);
  const setDrawer = useCallback(
    (open: boolean) => {
      setDrawerOpen(open);
      if (overlay) {
        if (!open) toggleRef.current?.focus();
        return;
      }
      dataStore.saveNotesDrawerOpen(open).catch(() => {
        showToast('Unable to remember the notes drawer setting on this device.', 'error');
      });
    },
    [overlay, showToast],
  );
  const closeDrawer = useCallback(() => setDrawer(false), [setDrawer]);

  // Tell screen readers when an edit leaves notes without their text.
  const unanchoredCount = inlineNotes.matched
    ? (data?.pageNotes ?? []).filter((note) => note.anchor && !inlineNotes.matched!.has(note.id)).length
    : 0;
  const lastUnanchored = useRef(unanchoredCount);
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    if (unanchoredCount > lastUnanchored.current) {
      setAnnouncement(`${unanchoredCount} ${unanchoredCount === 1 ? 'note no longer matches' : 'notes no longer match'} the page text.`);
    } else if (unanchoredCount < lastUnanchored.current) {
      setAnnouncement(unanchoredCount === 0 ? 'All notes match the page text again.' : '');
    }
    lastUnanchored.current = unanchoredCount;
  }, [unanchoredCount]);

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
            Back to library
          </Link>
        }
      />
    );
  }

  const pages = data?.pages ?? [];
  const completedSet = new Set(data?.completedPageIds ?? []);

  if (page.format === 'html') {
    return (
      <HtmlDocumentPage
        key={page.id}
        topic={topic}
        page={page}
        pages={pages}
        completedPageIds={completedSet}
        editable={editable}
      />
    );
  }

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
              Library
            </Link>
            <span aria-hidden="true">/</span>
            <PageSwitcher
              topic={topic}
              pages={pages}
              currentPageId={page.id}
              completedPageIds={completedSet}
              viewer={effectiveViewer}
              canCreate={editable}
            />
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
              ref={toggleRef}
              variant={drawerOpen ? 'primary' : 'secondary'}
              size="sm"
              aria-expanded={drawerOpen}
              aria-controls={NOTES_DRAWER_ID}
              onClick={() => setDrawer(!drawerOpen)}
            >
              <MessageSquare size={14} aria-hidden="true" />
              <span>Notes</span>
              <span className="tabular-nums">{pageNotes.length}</span>
              {unanchoredCount > 0 ? (
                <span className={styles.unanchoredBadge} title={`${unanchoredCount} unanchored`}>
                  <span className="sr-only">, {unanchoredCount} unanchored</span>
                  <span aria-hidden="true">!</span>
                </span>
              ) : null}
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

      <div className={`${styles.readerGrid} ${drawerOpen && !overlay ? styles.withDrawer : ''}`}>
        <article className={styles.articleCard}>
          <div>
            {editable ? (
              <PageInlineEditor
                key={page.id}
                topicId={topic.id}
                page={page}
                autoFocus={searchParams.get('edit') === '1'}
                annotations={inlineNotes.annotations}
                titleAdornment={
                  <button
                    type="button"
                    className={`${styles.completeToggle} ${isCompleted ? styles.completeDone : ''}`}
                    aria-pressed={isCompleted}
                    aria-label="Page complete"
                    title={isCompleted ? 'Completed — mark as incomplete' : 'Mark as complete'}
                    onClick={() => void handleToggleComplete()}
                    disabled={togglingProgress}
                  >
                    {isCompleted ? (
                      <CheckCircle2 size={22} aria-hidden="true" />
                    ) : (
                      <Circle size={22} aria-hidden="true" />
                    )}
                  </button>
                }
              />
            ) : (
              <MarkdownRenderer
                content={page.contentMd}
                emptyPlaceholder="This page has no content yet."
                resolveInternalLink={resolveInternalLink}
              />
            )}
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

        {editable ? (
          <PageNotesPanel
            topicId={topic.id}
            pageId={page.id}
            pageTitle={page.title}
            notes={pageNotes}
            inlineNotes={inlineNotes}
            open={drawerOpen}
            overlay={overlay}
            onClose={closeDrawer}
          />
        ) : null}
      </div>
      {editable ? inlineNotes.layer : null}
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
