import { ArrowRight, Award, Code2, FilePlus2, FileText, PenTool, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { isOwner } from '../../auth/permissions';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { NewTopicModal } from '../../components/NewTopicModal';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import type { AsyncResourceState } from '../../hooks/useAsyncResource';
import { useHomeData } from '../../hooks/useHomeData';
import { formatRelativeTime } from '../../utils/dates';
import { UNAVAILABLE_ITEM_LABEL } from '../../utils/unavailableItem';
import { computeStudyRank } from '../../utils/studyRank';
import styles from './HomePage.module.css';
import { TopicProgressCard } from './TopicProgressCard';

type QuickActionKind = 'page' | 'note' | 'snippet' | 'whiteboard';

export function HomePage() {
  const { effectiveViewer } = useAuth();
  const { topics, notes, snippets, reloadAll } = useHomeData();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [creating, setCreating] = useState<QuickActionKind | null>(null);
  const [newTopicOpen, setNewTopicOpen] = useState(false);
  const viewerIsOwner = isOwner(effectiveViewer);

  const handleQuickCreate = async (kind: QuickActionKind) => {
    if (!viewerIsOwner) {
      return;
    }

    try {
      setCreating(kind);
      if (kind === 'page') {
        const firstTopic = topics.data?.[0]?.topic;
        if (!firstTopic) {
          showToast('Create a topic first before adding a page.', 'error');
          return;
        }
        const page = await dataStore.createPage(effectiveViewer, {
          topicId: firstTopic.id,
          title: 'Untitled page',
        });
        navigate(`/topics/${page.topicId}/${page.id}?edit=1`);
        return;
      }

      if (kind === 'note') {
        const note = await dataStore.createNote(effectiveViewer, {
          title: 'Untitled note',
        });
        navigate(`/notes/${note.id}`);
        return;
      }

      if (kind === 'snippet') {
        const snippet = await dataStore.createSnippet(effectiveViewer, {
          title: 'Untitled snippet',
        });
        navigate(`/snippets/${snippet.id}`);
        return;
      }

      const board = await dataStore.createWhiteboard(effectiveViewer, {
        title: 'Untitled whiteboard',
      });
      navigate(`/boards/${board.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create item.', 'error');
    } finally {
      setCreating(null);
    }
  };

  if (topics.loading && !topics.data) {
    return (
      <div className={styles.page}>
        <div className={styles.loadingBlock} role="status">
          Loading workspace…
        </div>
      </div>
    );
  }

  if (topics.error) {
    return (
      <div className={styles.page}>
        <EmptyState
          tone="error"
          title="Unable to load Home"
          description={topics.error}
          action={
            <Button variant="secondary" onClick={reloadAll}>
              Retry
            </Button>
          }
        />
      </div>
    );
  }

  const topicSummaries = topics.data ?? [];
  const recentNotes = notes.data ?? [];
  const recentSnippets = snippets.data ?? [];
  // Only the topics the active viewer can access, so inaccessible topic titles never leak.
  const visibleTopicsById = new Map(topicSummaries.map(({ topic }) => [topic.id, topic]));
  const studyRank = computeStudyRank(topicSummaries);
  const newTopicButton = viewerIsOwner ? (
    <Button variant="secondary" onClick={() => setNewTopicOpen(true)}>
      <Plus size={15} aria-hidden="true" />
      <span>New topic</span>
    </Button>
  ) : null;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.heroTop}>
          <div className={styles.greetingBlock}>
            <h1 className={styles.heading}>
              Welcome back, {effectiveViewer?.name ?? 'Learner'}
            </h1>
            <p className={styles.subheading}>
              {viewerIsOwner
                ? 'Pick up a topic where you left off or capture something new.'
                : 'Read-only view of topics, notes, and snippets shared with you.'}
            </p>
          </div>

          <div className={styles.rankCard} aria-label="Study mastery progress">
            <span className={styles.rankIcon} aria-hidden="true">
              <Award size={16} />
            </span>
            <div className={styles.rankText}>
              <span className={styles.rankLabel}>{studyRank.label}</span>
              <span className={`${styles.rankCount} tabular-nums`}>
                {studyRank.completedPages} of {studyRank.totalPages}{' '}
                {studyRank.totalPages === 1 ? 'page' : 'pages'} completed
              </span>
            </div>
          </div>
        </div>

        {viewerIsOwner ? (
          <div className={styles.quickActions} aria-label="Quick create actions">
            <Button
              variant="primary"
              onClick={() => void handleQuickCreate('page')}
              disabled={creating !== null}
            >
              <FilePlus2 size={15} aria-hidden="true" />
              <span>{creating === 'page' ? 'Creating…' : 'Page'}</span>
            </Button>
            <Button
              variant="secondary"
              onClick={() => void handleQuickCreate('note')}
              disabled={creating !== null}
            >
              <FileText size={15} aria-hidden="true" />
              <span>{creating === 'note' ? 'Creating…' : 'Note'}</span>
            </Button>
            <Button
              variant="secondary"
              onClick={() => void handleQuickCreate('snippet')}
              disabled={creating !== null}
            >
              <Code2 size={15} aria-hidden="true" />
              <span>{creating === 'snippet' ? 'Creating…' : 'Snippet'}</span>
            </Button>
            <Button
              variant="secondary"
              onClick={() => void handleQuickCreate('whiteboard')}
              disabled={creating !== null}
            >
              <PenTool size={15} aria-hidden="true" />
              <span>{creating === 'whiteboard' ? 'Creating…' : 'Whiteboard'}</span>
            </Button>
          </div>
        ) : null}
      </header>

      <section className={styles.section} aria-labelledby="topics-heading">
        <div className={styles.sectionHeader}>
          <h2 id="topics-heading" className={styles.sectionTitle}>
            Topics
          </h2>
          {topicSummaries.length > 0 ? newTopicButton : null}
        </div>

        {topicSummaries.length === 0 ? (
          <EmptyState
            title="No topics available"
            description={
              viewerIsOwner
                ? 'Create a topic to start organizing your study material.'
                : 'No topics have been shared with you yet.'
            }
            action={newTopicButton}
          />
        ) : (
          <div className={styles.topicGrid}>
            {topicSummaries.map((summary) => (
              <TopicProgressCard key={summary.topic.id} summary={summary} />
            ))}
          </div>
        )}
      </section>

      <div className={styles.panelsGrid}>
        <section className={styles.panel} aria-labelledby="recent-notes-heading">
          <div className={styles.panelHeader}>
            <h2 id="recent-notes-heading" className={styles.panelTitle}>
              Recent notes
            </h2>
            <Link to="/notes" className={styles.viewAllLink}>
              <span>View all</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {notes.error || (notes.loading && !notes.data) ? (
            <PanelStatus resource={notes} />
          ) : recentNotes.length === 0 ? (
            <p className={styles.panelEmpty}>No accessible notes yet.</p>
          ) : (
            <ul className={styles.itemList}>
              {recentNotes.map((note) => {
                const linkedTopic = note.topicId ? visibleTopicsById.get(note.topicId) : undefined;
                return (
                  <li key={note.id} className={styles.itemRow}>
                    <Link to={`/notes/${note.id}`} className={styles.itemLink}>
                      <span className={styles.itemTitle}>{note.title}</span>
                      <span className={styles.itemMeta}>
                        {note.topicId ? (
                          <>
                            <span className={styles.metaLabel}>
                              {linkedTopic?.name ?? UNAVAILABLE_ITEM_LABEL}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        ) : null}
                        <time
                          dateTime={note.updatedAt}
                          className="tabular-nums"
                        >
                          {formatRelativeTime(note.updatedAt)}
                        </time>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="recent-snippets-heading">
          <div className={styles.panelHeader}>
            <h2 id="recent-snippets-heading" className={styles.panelTitle}>
              Recent snippets
            </h2>
            <Link to="/snippets" className={styles.viewAllLink}>
              <span>View all</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {snippets.error || (snippets.loading && !snippets.data) ? (
            <PanelStatus resource={snippets} />
          ) : recentSnippets.length === 0 ? (
            <p className={styles.panelEmpty}>No accessible snippets yet.</p>
          ) : (
            <ul className={styles.itemList}>
              {recentSnippets.map((snippet) => {
                const linkedTopic = snippet.topicId
                  ? visibleTopicsById.get(snippet.topicId)
                  : undefined;
                return (
                  <li key={snippet.id} className={styles.itemRow}>
                    <Link to={`/snippets/${snippet.id}`} className={styles.itemLink}>
                      <span className={styles.itemTitle}>{snippet.title}</span>
                      <span className={styles.itemMeta}>
                        <span className={styles.langLabel}>{snippet.language}</span>
                        {snippet.topicId ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={styles.metaLabel}>
                              {linkedTopic?.name ?? UNAVAILABLE_ITEM_LABEL}
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <time
                          dateTime={snippet.updatedAt}
                          className="tabular-nums"
                        >
                          {formatRelativeTime(snippet.updatedAt)}
                        </time>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {viewerIsOwner ? (
        <NewTopicModal
          open={newTopicOpen}
          onClose={() => setNewTopicOpen(false)}
          onCreated={(topic) => {
            navigate(`/topics/${topic.id}`);
            // The opener goes away with this screen.
            document.getElementById('main')?.focus({ preventScroll: true });
          }}
        />
      ) : null}
    </div>
  );
}

/** A panel that has nothing to list yet: still loading, or failed with its own Retry. */
function PanelStatus({ resource }: { resource: AsyncResourceState<unknown> }) {
  if (!resource.error) {
    return (
      <p className={styles.panelEmpty} role="status">
        Loading…
      </p>
    );
  }
  return (
    <div className={styles.panelError}>
      <p role="alert">{resource.error}</p>
      <Button variant="secondary" size="sm" onClick={() => void resource.reload()}>
        Retry
      </Button>
    </div>
  );
}
