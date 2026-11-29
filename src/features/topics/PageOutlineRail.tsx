import { CheckCircle2, Circle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button';
import type { Page } from '../../types/models';
import styles from './PageOutlineRail.module.css';

interface PageOutlineRailProps {
  topicId: string;
  topicName: string;
  pages: Page[];
  currentPageId: string;
  completedPageIds: ReadonlySet<string>;
  isCurrentCompleted: boolean;
  togglingProgress: boolean;
  /** Omitted to hide the button, e.g. while the Owner previews as a Friend. */
  onToggleComplete?: () => void;
}

export function PageOutlineRail({
  topicId,
  topicName,
  pages,
  currentPageId,
  completedPageIds,
  isCurrentCompleted,
  togglingProgress,
  onToggleComplete,
}: PageOutlineRailProps) {
  return (
    <aside className={styles.rail} aria-label={`${topicName} pages`}>
      <div className={styles.header}>
        <Link to={`/topics/${topicId}`} className={styles.topicLink}>
          {topicName}
        </Link>
        <span className={`${styles.count} tabular-nums`}>
          {pages.length} {pages.length === 1 ? 'page' : 'pages'}
        </span>
      </div>

      <ol className={styles.list}>
        {pages.map((page, index) => {
          const active = page.id === currentPageId;
          const completed = completedPageIds.has(page.id);
          return (
            <li key={page.id}>
              <Link
                to={`/topics/${topicId}/${page.id}`}
                aria-current={active ? 'page' : undefined}
                className={`${styles.item} ${active ? styles.itemActive : ''}`}
              >
                <span className={`${styles.index} tabular-nums`}>
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className={styles.title}>{page.title}</span>
                <span
                  className={completed ? styles.checkDone : styles.checkTodo}
                  aria-label={completed ? 'Completed' : 'Not completed'}
                >
                  {completed ? (
                    <CheckCircle2 size={14} aria-hidden="true" />
                  ) : (
                    <Circle size={14} aria-hidden="true" />
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>

      {onToggleComplete ? (
        <div className={styles.footer}>
          <Button
            variant={isCurrentCompleted ? 'secondary' : 'primary'}
            className={styles.completeButton}
            onClick={onToggleComplete}
            disabled={togglingProgress}
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>
              {togglingProgress
                ? 'Updating…'
                : isCurrentCompleted
                  ? 'Completed'
                  : 'Mark as complete'}
            </span>
          </Button>
        </div>
      ) : null}
    </aside>
  );
}
