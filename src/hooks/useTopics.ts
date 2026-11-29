import { useAuth } from '../auth/AuthContext';
import { dataStore } from '../data/store';
import type { Topic } from '../types/models';
import { useAsyncResource } from './useAsyncResource';

export function useTopics() {
  const { effectiveViewer, loading: authLoading } = useAuth();

  const resource = useAsyncResource<Topic[]>(
    async () => {
      if (!effectiveViewer) {
        return [];
      }
      return dataStore.getTopics(effectiveViewer);
    },
    [effectiveViewer],
  );

  return {
    data: resource.data ?? [],
    loading: authLoading || resource.loading,
    error: resource.error,
    reload: resource.reload,
  };
}
