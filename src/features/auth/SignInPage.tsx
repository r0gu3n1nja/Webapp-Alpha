import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { dataStore } from '../../data/store';
import styles from './SignInPage.module.css';

export function SignInPage() {
  const { currentUser, loading, error, signIn } = useAuth();
  const isLocal = dataStore.backend === 'local';

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null);

  if (currentUser) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const address = email.trim();
    if (!isLocal && !address) {
      setSubmitError('Enter your email address.');
      return;
    }

    try {
      setSubmitting(true);
      setSubmitError(null);
      await signIn(isLocal ? undefined : address);
      if (!isLocal) {
        setLinkSentTo(address);
      }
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
            {isLocal
              ? 'This demo keeps its data in this browser. Continue as the demo Owner.'
              : 'Owner sign-in. We email you a one-time sign-in link.'}
          </p>
        </div>

        {loading ? (
          <p className={styles.meta}>Loading…</p>
        ) : error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : linkSentTo ? (
          <div className={styles.roleNote} role="status">
            <span className={styles.roleNoteTitle}>Check your email</span>
            <p className={styles.roleNoteText}>
              A sign-in link was sent to {linkSentTo}. Open it in this browser to finish signing in.
            </p>
          </div>
        ) : (
          <form className={styles.form} onSubmit={handleSubmit}>
            {isLocal ? null : (
              <div className={styles.field}>
                <label htmlFor="signin-email" className={styles.label}>
                  Email
                </label>
                <input
                  id="signin-email"
                  type="email"
                  autoComplete="email"
                  required
                  className={styles.select}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
            )}

            {submitError ? (
              <p className={styles.error} role="alert">
                {submitError}
              </p>
            ) : null}

            <div className={styles.actions}>
              <Button type="submit" variant="primary" disabled={submitting}>
                {isLocal
                  ? submitting
                    ? 'Signing in…'
                    : 'Continue as demo Owner'
                  : submitting
                    ? 'Sending…'
                    : 'Email me a sign-in link'}
              </Button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
