import { ShieldCheck } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { PhasePlaceholder } from '../../components/PhasePlaceholder';
import { dataStore } from '../../data/store';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import styles from './PublicSharePage.module.css';

/**
 * Standalone anonymous public share route (/s/:shareToken).
 * Mounted outside AuthProvider so it never triggers auto-sign-in or session writes.
 */
export function PublicSharePage() {
  const { shareToken } = useParams<{ shareToken: string }>();

  const resource = useAsyncResource<boolean>(
    async () => {
      if (!shareToken) {
        return false;
      }
      const match = await dataStore.getByShareToken(shareToken);
      return match !== null;
    },
    [shareToken],
    false,
  );

  const unavailable = !resource.loading && !resource.error && resource.data !== true;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <span className={styles.brand}>
            <ShieldCheck size={18} className={styles.brandIcon} aria-hidden="true" />
            <span>Learning Hub</span>
          </span>
          <span className={styles.modeLabel}>Anonymous read-only link</span>
        </div>
      </header>

      <main className={styles.main}>
        <PhasePlaceholder
          title="Public shared view"
          phase={5}
          loading={resource.loading}
          error={resource.error}
          unavailable={unavailable}
          showHomeLink={false}
        />
      </main>
    </div>
  );
}
