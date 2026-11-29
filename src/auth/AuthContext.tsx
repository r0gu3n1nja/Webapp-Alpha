import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { dataStore, StoredDataError } from '../data/store';
import type { Role, User, Viewer } from '../types/models';

interface AuthContextValue {
  users: User[];
  currentUser: User | null;
  viewingAsRole: Role;
  effectiveViewer: Viewer;
  loading: boolean;
  error: string | null;
  dataUnreadable: boolean;
  signIn: (userId: string) => Promise<void>;
  setViewingAsRole: (role: Role) => Promise<void>;
  refreshUsers: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const PREVIEW_FRIEND_FALLBACK: User = {
  id: 'preview-friend-viewer',
  name: 'Friend Preview',
  email: 'preview@learninghub.local',
  role: 'friend',
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [viewingAsRole, setViewingAsRoleState] = useState<Role>('owner');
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
      let activeRole: Role = defaultOwner?.role ?? 'owner';

      if (storedSession?.userId) {
        const matched = availableUsers.find((user) => user.id === storedSession.userId);
        if (matched) {
          activeUser = matched;
          activeRole =
            matched.role === 'owner' ? storedSession.viewingAsRole : 'friend';
        }
      } else if (defaultOwner) {
        // Persist initial auto-sign-in session under the dedicated session key.
        await dataStore.saveSession({
          userId: defaultOwner.id,
          viewingAsRole: 'owner',
        });
      }

      setCurrentUser(activeUser);
      setViewingAsRoleState(activeRole);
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
      const nextRole: Role = target.role;
      await dataStore.saveSession({ userId: target.id, viewingAsRole: nextRole });
      setCurrentUser(target);
      setViewingAsRoleState(nextRole);
    },
    [users],
  );

  const setViewingAsRole = useCallback(
    async (role: Role) => {
      if (!currentUser || currentUser.role !== 'owner') {
        return;
      }
      await dataStore.saveSession({ userId: currentUser.id, viewingAsRole: role });
      setViewingAsRoleState(role);
    },
    [currentUser],
  );

  const effectiveViewer = useMemo<Viewer>(() => {
    if (!currentUser) {
      return null;
    }
    if (currentUser.role === 'owner' && viewingAsRole === 'friend') {
      const friendAccount = users.find((user) => user.role === 'friend');
      return friendAccount ?? PREVIEW_FRIEND_FALLBACK;
    }
    return currentUser;
  }, [currentUser, users, viewingAsRole]);

  const value = useMemo<AuthContextValue>(
    () => ({
      users,
      currentUser,
      viewingAsRole,
      effectiveViewer,
      loading,
      error,
      dataUnreadable,
      signIn,
      setViewingAsRole,
      refreshUsers: loadSession,
    }),
    [users, currentUser, viewingAsRole, effectiveViewer, loading, error, dataUnreadable, signIn, setViewingAsRole, loadSession],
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
