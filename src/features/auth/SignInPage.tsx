import { ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { useToast } from '../../context/ToastContext';
import styles from './SignInPage.module.css';

export function SignInPage() {
  const { users, currentUser, loading, error, signIn } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [selectedUserId, setSelectedUserId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedUserId && users.length > 0) {
      setSelectedUserId(currentUser?.id ?? users[0].id);
    }
  }, [users, currentUser, selectedUserId]);

  const selectedUser = users.find((user) => user.id === selectedUserId);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedUserId) {
      setSubmitError('Please select a user account.');
      return;
    }

    try {
      setSubmitting(true);
      setSubmitError(null);
      await signIn(selectedUserId);
      const chosen = users.find((user) => user.id === selectedUserId);
      showToast(`Signed in as ${chosen?.name ?? 'user'}.`, 'success');
      navigate('/');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <main className={styles.card}>
        <div className={styles.brand}>
          <ShieldCheck size={20} className={styles.brandIcon} aria-hidden="true" />
          <span className={styles.brandName}>Learning Hub</span>
        </div>

        <div className={styles.intro}>
          <h1 className={styles.title}>Sign in</h1>
          <p className={styles.subtitle}>
            Choose a local workspace profile to explore Learning Hub as the Owner or as a Friend.
          </p>
        </div>

        {loading ? (
          <p className={styles.meta}>Loading profiles…</p>
        ) : error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : (
          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.field}>
              <label htmlFor="signin-user-select" className={styles.label}>
                Profile
              </label>
              <select
                id="signin-user-select"
                className={styles.select}
                value={selectedUserId}
                onChange={(event) => setSelectedUserId(event.target.value)}
              >
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} ({user.role === 'owner' ? 'Owner' : 'Friend'})
                  </option>
                ))}
              </select>
            </div>

            {selectedUser ? (
              <div className={styles.roleNote}>
                <span className={styles.roleNoteTitle}>
                  {selectedUser.role === 'owner' ? 'Owner permissions' : 'Friend permissions'}
                </span>
                <p className={styles.roleNoteText}>
                  {selectedUser.role === 'owner'
                    ? 'Full access to create, edit, and share topics, pages, notes, snippets, and whiteboards.'
                    : 'Read-only access to items shared with Friends or Anyone with link. Private items remain hidden.'}
                </p>
              </div>
            ) : null}

            {submitError ? (
              <p className={styles.error} role="alert">
                {submitError}
              </p>
            ) : null}

            <div className={styles.actions}>
              <Button type="submit" variant="primary" disabled={submitting || !selectedUserId}>
                {submitting ? 'Signing in…' : 'Continue'}
              </Button>
              <Link to="/" className={styles.backLink}>
                Back to workspace
              </Link>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
