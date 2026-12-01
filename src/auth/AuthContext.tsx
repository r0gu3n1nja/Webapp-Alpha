import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { dataStore, StoredDataError } from '../data/store';
import type { User, Viewer } from '../types/models';

interface AuthContextValue {
  users: User[];
  currentUser: User | null;
  /** The viewer every store call runs as: the signed-in user, or null. */
  effectiveViewer: Viewer;
  loading: boolean;
  error: string | null;
  dataUnreadable: boolean;
  signIn: (userId: string) => Promise<void>;
  refreshUsers: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dataUnreadable, setDataUnreadable] = useState(false);

  const loadSession = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setDataUnreadable(false);
      const [availableUsers, storedSession] = await Promise.all([
        dataStore.getUsers(),
        dataStore.getSession(),
      ]);
      setUsers(availableUsers);

      const defaultOwner =
        availableUsers.find((user) => user.role === 'owner') ?? availableUsers[0] ?? null;

      let activeUser = defaultOwner;

      if (storedSession?.userId) {
        const matched = availableUsers.find((user) => user.id === storedSession.userId);
        if (matched) {
          activeUser = matched;
        }
      } else if (defaultOwner) {
        // Persist initial auto-sign-in session under the dedicated session key.
        await dataStore.saveSession({ userId: defaultOwner.id });
      }

      setCurrentUser(activeUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load user session.');
      setDataUnreadable(err instanceof StoredDataError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const signIn = useCallback(
    async (userId: string) => {
      const target = users.find((user) => user.id === userId);
      if (!target) {
        throw new Error('Selected user was not found.');
      }
      await dataStore.saveSession({ userId: target.id });
      setCurrentUser(target);
    },
    [users],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      users,
      currentUser,
      effectiveViewer: currentUser,
      loading,
      error,
      dataUnreadable,
      signIn,
      refreshUsers: loadSession,
    }),
    [users, currentUser, loading, error, dataUnreadable, signIn, loadSession],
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
