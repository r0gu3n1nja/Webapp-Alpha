import { ShieldCheck } from 'lucide-react';
import { Route, Routes, useParams } from 'react-router-dom';
import { PhasePlaceholder } from '../../components/PhasePlaceholder';
import { dataStore } from '../../data/store';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import styles from './PublicSharePage.module.css';
import { NotAvailable, SharedBoardRoute, SharedHome, SharedPageRoute, SharedSnippetRoute } from './SharedViews';

/**
 * Anonymous read-only share view (/s/:token/*). Mounted outside AuthProvider, so it never
 * signs anyone in or reads the Owner's data: everything comes from one getShared call per token.
 */
export function PublicSharePage() {
  const { token = '' } = useParams<{ token: string }>();
  const resource = useAsyncResource(() => dataStore.getShared(token), [token], false);
  const view = resource.data;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <span className={styles.brand}>
            <ShieldCheck size={18} className={styles.brandIcon} aria-hidden="true" />
            <span>Learning Hub</span>
          </span>
          <span className={styles.modeLabel}>Read-only shared view</span>
        </div>
      </header>

      <main className={styles.main}>
        {resource.loading || resource.error || !view ? (
          <PhasePlaceholder
            title="Not available"
            phase={5}
            loading={resource.loading}
            error={resource.error}
            unavailable
            showHomeLink={false}
          />
        ) : (
          <Routes>
            <Route index element={<SharedHome view={view} token={token} />} />
            <Route path="pages/:id" element={<SharedPageRoute view={view} token={token} />} />
            <Route path="snippets/:id" element={<SharedSnippetRoute view={view} token={token} />} />
            <Route path="boards/:id" element={<SharedBoardRoute view={view} token={token} />} />
            <Route path="*" element={<NotAvailable />} />
          </Routes>
        )}
      </main>
    </div>
  );
}
