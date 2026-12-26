import { useAuth } from '../auth/AuthContext';
import { dataStore } from '../data/store';
import { useAsyncResource } from './useAsyncResource';

const RECENT_LIMIT = 5;

/** Three separate loads: a notes or snippets failure must not hide the topics. */
export function useHomeData() {
  const { effectiveViewer, loading: authLoading } = useAuth();

  const topics = useAsyncResource(
    async () => (effectiveViewer ? dataStore.getTopicProgressSummaries(effectiveViewer) : []),
    [effectiveViewer],
  );
  const notes = useAsyncResource(
    async () => (effectiveViewer ? (await dataStore.getNotes(effectiveViewer)).slice(0, RECENT_LIMIT) : []),
    [effectiveViewer],
  );
  const snippets = useAsyncResource(
    async () => (effectiveViewer ? (await dataStore.getSnippets(effectiveViewer)).slice(0, RECENT_LIMIT) : []),
    [effectiveViewer],
  );

  return {
    topics: { ...topics, loading: authLoading || topics.loading },
    notes,
    snippets,
    reloadAll: () => {
      for (const resource of [topics, notes, snippets]) {
        void resource.reload();
      }
    },
  };
}
