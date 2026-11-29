import { dataStore } from '../data/store';
import type { Snippet, Topic, Viewer } from '../types/models';
import { useAsyncResource } from './useAsyncResource';

export interface SnippetsWorkspaceData {
  snippets: Snippet[];
  topics: Topic[];
  topicsById: Map<string, Topic>;
}

export function useSnippetsWorkspace(viewer: Viewer) {
  return useAsyncResource<SnippetsWorkspaceData>(
    async () => {
      const [snippets, topics] = await Promise.all([
        dataStore.getSnippets(viewer),
        dataStore.getTopics(viewer),
      ]);

      return {
        snippets,
        topics,
        topicsById: new Map<string, Topic>(topics.map((topic) => [topic.id, topic])),
      };
    },
    [viewer?.id, viewer?.role],
  );
}
