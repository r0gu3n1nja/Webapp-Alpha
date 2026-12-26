import { Link } from 'react-router-dom';
import { TopicIcon } from '../../components/TopicIcon';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import type { TopicProgressSummary } from '../../types/models';
import styles from './TopicProgressCard.module.css';

interface TopicProgressCardProps {
  summary: TopicProgressSummary;
}

export function TopicProgressCard({ summary }: TopicProgressCardProps) {
  const { topic, totalPages, completedPages, currentPage, currentPageNumber } = summary;

  const percent = totalPages > 0 ? Math.round((completedPages / totalPages) * 100) : 0;

  return (
    <div className={styles.card}>
      <div className={styles.topRow}>
        <Link to={`/topics/${topic.id}`} className={`${styles.topicTag} ${currentPage ? '' : styles.cover}`}>
          <span
            className={styles.iconFrame}
            style={{ color: topic.color }}
            aria-hidden="true"
          >
            <TopicIcon icon={topic.icon} topicName={topic.name} size={15} />
          </span>
          <span className={styles.topicName}>{topic.name}</span>
        </Link>
        <VisibilityBadge visibility={topic.visibility} />
      </div>

      {currentPage ? (
        <Link to={`/topics/${topic.id}/${currentPage.id}`} className={`${styles.pageTitle} ${styles.cover}`}>
          {currentPage.title}
        </Link>
      ) : (
        <p className={styles.pageTitle}>No pages yet</p>
      )}

      <div className={styles.footer}>
        <div className={styles.progressMeta}>
          <span className="tabular-nums">
            {totalPages > 0
              ? `Page ${currentPageNumber} of ${totalPages}`
              : '0 pages'}
          </span>
          <span className="tabular-nums">{percent}%</span>
        </div>

        <div
          className={styles.track}
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${topic.name} progress`}
        >
          <div
            className={styles.fill}
            style={{ width: `${percent}%`, backgroundColor: topic.color }}
          />
        </div>
      </div>
    </div>
  );
}
