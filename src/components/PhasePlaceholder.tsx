import { Link } from 'react-router-dom';
import { EmptyState } from './EmptyState';
import styles from './PhasePlaceholder.module.css';

interface PhasePlaceholderProps {
  title: string;
  phase: number;
  loading?: boolean;
  error?: string | null;
  unavailable?: boolean;
  showHomeLink?: boolean;
}

export function PhasePlaceholder({
  title,
  phase,
  loading = false,
  error = null,
  unavailable = false,
  showHomeLink = true,
}: PhasePlaceholderProps) {
  if (loading) {
    return (
      <div className={styles.loading} role="status">
        Loading…
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        tone="error"
        title="Unable to load view"
        description={error}
        action={
          showHomeLink ? (
            <Link to="/" className={styles.homeLink}>
              Back to library
            </Link>
          ) : undefined
        }
      />
    );
  }

  if (unavailable) {
    return (
      <EmptyState
        title="Not available"
        description="This item does not exist or you do not have permission to view it."
        action={
          showHomeLink ? (
            <Link to="/" className={styles.homeLink}>
              Back to library
            </Link>
          ) : undefined
        }
      />
    );
  }

  return (
    <EmptyState
      title={title}
      description={`Coming in Phase ${phase}.`}
      action={
        showHomeLink ? (
          <Link to="/" className={styles.homeLink}>
            Back to library
          </Link>
        ) : undefined
      }
    />
  );
}
