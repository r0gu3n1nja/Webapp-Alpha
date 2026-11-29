import { useAuth } from '../auth/AuthContext';
import { dataStore } from '../data/store';
import type { Note, Page, Topic } from '../types/models';
import { useAsyncResource } from './useAsyncResource';

export interface TopicDetailData {
  topic: Topic | null;
  pages: Page[];
  completedPageIds: string[];
}

export interface PageReaderData {
  topic: Topic | null;
  pages: Page[];
  page: Page | null;
  completedPageIds: string[];
  pageNotes: Note[];
}

export function useTopicDetail(topicId: string | undefined) {
  const { effectiveViewer, loading: authLoading } = useAuth();

  const resource = useAsyncResource<TopicDetailData>(
    async () => {
      if (!topicId || !effectiveViewer) {
        return { topic: null, pages: [], completedPageIds: [] };
      }
      const topic = await dataStore.getTopic(effectiveViewer, topicId);
      if (!topic) {
        return { topic: null, pages: [], completedPageIds: [] };
      }
      const [pages, progress] = await Promise.all([
        dataStore.getPagesByTopic(effectiveViewer, topic.id),
        dataStore.getProgress(effectiveViewer),
      ]);
      return {
        topic,
        pages,
        completedPageIds: progress.map((entry) => entry.pageId),
      };
    },
    [effectiveViewer, topicId],
  );

  return {
    data: resource.data,
    loading: authLoading || resource.loading,
    error: resource.error,
    reload: resource.reload,
  };
}

export function usePageReaderData(
  topicId: string | undefined,
  pageId: string | undefined,
) {
  const { effectiveViewer, loading: authLoading } = useAuth();

  const resource = useAsyncResource<PageReaderData>(
    async () => {
      if (!topicId || !pageId || !effectiveViewer) {
        return {
          topic: null,
          pages: [],
          page: null,
          completedPageIds: [],
          pageNotes: [],
        };
      }

      const [topic, page] = await Promise.all([
        dataStore.getTopic(effectiveViewer, topicId),
        dataStore.getPage(effectiveViewer, topicId, pageId),
      ]);

      if (!topic || !page) {
        return {
          topic: null,
          pages: [],
          page: null,
          completedPageIds: [],
          pageNotes: [],
        };
      }

      const [pages, progress, pageNotes] = await Promise.all([
        dataStore.getPagesByTopic(effectiveViewer, topic.id),
        dataStore.getProgress(effectiveViewer),
        dataStore.getNotesByPage(effectiveViewer, page.id),
      ]);

      return {
        topic,
        pages,
        page,
        completedPageIds: progress.map((entry) => entry.pageId),
        pageNotes,
      };
    },
    [effectiveViewer, topicId, pageId],
  );

  return {
    data: resource.data,
    loading: authLoading || resource.loading,
    error: resource.error,
    reload: resource.reload,
  };
}
