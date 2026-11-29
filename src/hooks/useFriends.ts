import { useAuth } from '../auth/AuthContext';
import { dataStore } from '../data/store';
import type { Friend } from '../types/models';
import { useAsyncResource } from './useAsyncResource';

export function useFriends() {
  const { effectiveViewer, loading: authLoading } = useAuth();

  const resource = useAsyncResource<Friend[]>(
    async () => dataStore.getFriends(effectiveViewer),
    [effectiveViewer],
  );

  return {
    data: resource.data ?? [],
    loading: authLoading || resource.loading,
    error: resource.error,
    reload: resource.reload,
  };
}
