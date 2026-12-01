import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { dataStore, NotOwnerError, StoredDataError } from '../data/store';
import type { User, Viewer } from '../types/models';

interface AuthContextValue {
  currentUser: User | null;
  /** The viewer every store call runs as: the signed-in Owner, or null. */
  effectiveViewer: Viewer;
  loading: boolean;
  error: string | null;
  dataUnreadable: boolean;
  /** Signed in with an account that is not the Owner. */
  noAccess: boolean;
  /** Local: signs in the demo Owner. Supabase: emails a magic link. */
  signIn: (email?: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUsers: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dataUnreadable, setDataUnreadable] = useState(false);
  const [noAccess, setNoAccess] = useState(false);

  const loadSession = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setDataUnreadable(false);
      setNoAccess(false);
      setCurrentUser(await dataStore.getCurrentUser());
    } catch (err) {
      setCurrentUser(null);
      if (err instanceof NotOwnerError) {
        setNoAccess(true);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load user session.');
        setDataUnreadable(err instanceof StoredDataError);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const signIn = useCallback(
    async (email?: string) => {
      await dataStore.signIn(email);
      await loadSession();
    },
    [loadSession],
  );

  const signOut = useCallback(async () => {
    await dataStore.signOut();
    await loadSession();
  }, [loadSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      currentUser,
      effectiveViewer: currentUser,
      loading,
      error,
      dataUnreadable,
      noAccess,
      signIn,
      signOut,
      refreshUsers: loadSession,
    }),
    [currentUser, loading, error, dataUnreadable, noAccess, signIn, signOut, loadSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}
