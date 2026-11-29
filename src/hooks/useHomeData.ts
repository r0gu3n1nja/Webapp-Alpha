import { useAuth } from '../auth/AuthContext';
import { dataStore } from '../data/store';
import type { Note, Snippet, Topic, TopicProgressSummary } from '../types/models';
import { useAsyncResource } from './useAsyncResource';

export interface HomeDashboardData {
  topicSummaries: TopicProgressSummary[];
  recentNotes: Note[];
  recentSnippets: Snippet[];
  visibleTopicsById: Record<string, Topic>;
}

const RECENT_LIMIT = 5;

export function useHomeData() {
  const { effectiveViewer, loading: authLoading } = useAuth();

  const resource = useAsyncResource<HomeDashboardData>(
    async () => {
      if (!effectiveViewer) {
        return {
          topicSummaries: [],
          recentNotes: [],
          recentSnippets: [],
          visibleTopicsById: {},
        };
      }

      const [topicSummaries, notes, snippets] = await Promise.all([
        dataStore.getTopicProgressSummaries(effectiveViewer),
        dataStore.getNotes(effectiveViewer),
        dataStore.getSnippets(effectiveViewer),
      ]);

      // Only map topics the active viewer can access so inaccessible topic titles never leak.
      const visibleTopicsById: Record<string, Topic> = {};
      for (const summary of topicSummaries) {
        visibleTopicsById[summary.topic.id] = summary.topic;
      }

      return {
        topicSummaries,
        recentNotes: notes.slice(0, RECENT_LIMIT),
        recentSnippets: snippets.slice(0, RECENT_LIMIT),
        visibleTopicsById,
      };
    },
    [effectiveViewer],
  );

  return {
    data: resource.data,
    loading: authLoading || resource.loading,
    error: resource.error,
    reload: resource.reload,
  };
}
