import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { dataStore } from '../../data/store';
import styles from './AuthErrorScreen.module.css';

/**
 * Shown when the session can't load. If saved data is unreadable, offers a reset
 * that keeps a backup copy instead of leaving the app unusable.
 */
export function AuthErrorScreen() {
  const { error, dataUnreadable, noAccess, refreshUsers, signOut } = useAuth();
  const [working, setWorking] = useState(false);
  const [recoverError, setRecoverError] = useState<string | null>(null);

  const handleRecover = async () => {
    try {
      setWorking(true);
      setRecoverError(null);
      await dataStore.recoverUnreadableData();
      await refreshUsers();
    } catch (err) {
      setRecoverError(err instanceof Error ? err.message : 'Recovery failed.');
    } finally {
      setWorking(false);
    }
  };

  if (noAccess) {
    return (
      <main className={styles.page}>
        <EmptyState
          tone="error"
          title="No access"
          description="This account can't use this Learning Hub. Only the Owner can sign in."
          action={
            <Button variant="secondary" onClick={() => void signOut()}>
              Sign out
            </Button>
          }
        />
      </main>
    );
  }

  const description = dataUnreadable
    ? `${error ?? ''} Resetting keeps a backup of the unreadable data in this browser and loads the demo workspace.`
    : error ?? 'Unable to load your session.';

  return (
    <main className={styles.page}>
      <EmptyState
        tone="error"
        title={dataUnreadable ? 'Saved data could not be read' : 'Could not load Learning Hub'}
        description={recoverError ? `${description} ${recoverError}` : description}
        action={
          dataUnreadable ? (
            <Button variant="danger" disabled={working} onClick={() => void handleRecover()}>
              {working ? 'Resetting…' : 'Back up and reset'}
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => void refreshUsers()}>
              Try again
            </Button>
          )
        }
      />
    </main>
  );
}
