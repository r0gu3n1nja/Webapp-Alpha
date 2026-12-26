import { dataStore } from '../data/store';
import type { DocumentSummary, Note, Topic, Viewer } from '../types/models';
import { useAsyncResource } from './useAsyncResource';

export interface NotesWorkspaceData {
  notes: Note[];
  topics: Topic[];
  topicsById: Map<string, Topic>;
  /** In the order of the topic. */
  pagesByTopicId: Map<string, DocumentSummary[]>;
  pagesById: Map<string, DocumentSummary>;
}

export function useNotesWorkspace(viewer: Viewer) {
  return useAsyncResource<NotesWorkspaceData>(
    async () => {
      const [notes, topics, documents] = await Promise.all([
        dataStore.getNotes(viewer),
        dataStore.getTopics(viewer),
        dataStore.getLibrary(viewer),
      ]);
      documents.sort((a, b) => a.order - b.order); // the library lists the newest first

      const topicsById = new Map<string, Topic>(topics.map((topic) => [topic.id, topic]));
      const pagesByTopicId = new Map(topics.map((topic) => [topic.id, documents.filter((page) => page.topicId === topic.id)]));
      const pagesById = new Map(documents.map((page) => [page.id, page]));

      return {
        notes,
        topics,
        topicsById,
        pagesByTopicId,
        pagesById,
      };
    },
    [viewer?.id],
  );
}
