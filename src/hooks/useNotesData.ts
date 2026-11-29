import { dataStore } from '../data/store';
import type { Note, Page, Topic, Viewer, Whiteboard } from '../types/models';
import { useAsyncResource } from './useAsyncResource';

export interface NotesWorkspaceData {
  notes: Note[];
  topics: Topic[];
  topicsById: Map<string, Topic>;
  pagesByTopicId: Map<string, Page[]>;
  pagesById: Map<string, Page>;
  whiteboards: Whiteboard[];
}

export function useNotesWorkspace(viewer: Viewer) {
  return useAsyncResource<NotesWorkspaceData>(
    async () => {
      const [notes, topics, whiteboards] = await Promise.all([
        dataStore.getNotes(viewer),
        dataStore.getTopics(viewer),
        dataStore.getWhiteboards(viewer),
      ]);

      const pageGroups = await Promise.all(
        topics.map(async (topic) => ({
          topicId: topic.id,
          pages: await dataStore.getPagesByTopic(viewer, topic.id),
        })),
      );

      const topicsById = new Map<string, Topic>(topics.map((topic) => [topic.id, topic]));
      const pagesByTopicId = new Map<string, Page[]>();
      const pagesById = new Map<string, Page>();

      for (const group of pageGroups) {
        pagesByTopicId.set(group.topicId, group.pages);
        for (const page of group.pages) {
          pagesById.set(page.id, page);
        }
      }

      return {
        notes,
        topics,
        topicsById,
        pagesByTopicId,
        pagesById,
        whiteboards,
      };
    },
    [viewer?.id, viewer?.role],
  );
}
