import { useCallback } from 'react';
import { dataStore } from '../data/store';
import type { Viewer } from '../types/models';
import { UNAVAILABLE_ITEM_LABEL } from '../utils/unavailableItem';
import { useAsyncResource } from './useAsyncResource';

export interface InternalLinkResolution {
  accessible: boolean;
  label: string;
}

export type InternalLinkResolver = (href: string) => InternalLinkResolution | null;

interface AccessibleIndex {
  topics: Map<string, string>;
  pages: Map<string, string>;
  notes: Map<string, string>;
  snippets: Map<string, string>;
  whiteboards: Map<string, string>;
}

const BOARD_PATH = /^\/boards\/([^/?#]+)$/;
const TOPIC_PAGE_PATH = /^\/topics\/([^/?#]+)\/([^/?#]+)$/;
const TOPIC_PATH = /^\/topics\/([^/?#]+)$/;
const NOTE_PATH = /^\/notes\/([^/?#]+)$/;
const SNIPPET_PATH = /^\/snippets\/([^/?#]+)$/;

/**
 * Loads viewer-accessible resource titles through DataStore so internal Markdown links
 * (/boards/:id, /topics/:topicId, /topics/:topicId/:pageId, /notes/:id, /snippets/:id)
 * always display live viewer-accessible titles or "Unavailable item" with no title leaked.
 */
export function useInternalLinkResolver(viewer: Viewer): InternalLinkResolver {
  const { data } = useAsyncResource<AccessibleIndex>(
    async () => {
      const [topics, notes, snippets, whiteboards] = await Promise.all([
        dataStore.getTopics(viewer),
        dataStore.getNotes(viewer),
        dataStore.getSnippets(viewer),
        dataStore.getWhiteboards(viewer),
      ]);

      const pagesByTopic = await Promise.all(
        topics.map((topic) => dataStore.getPagesByTopic(viewer, topic.id)),
      );

      const pageMap = new Map<string, string>();
      for (const topicPages of pagesByTopic) {
        for (const page of topicPages) {
          pageMap.set(`${page.topicId}/${page.id}`, page.title);
        }
      }

      return {
        topics: new Map(topics.map((topic) => [topic.id, topic.name])),
        pages: pageMap,
        notes: new Map(notes.map((note) => [note.id, note.title])),
        snippets: new Map(snippets.map((snippet) => [snippet.id, snippet.title])),
        whiteboards: new Map(whiteboards.map((board) => [board.id, board.title])),
      };
    },
    [viewer?.id, viewer?.role],
  );

  return useCallback(
    (href: string): InternalLinkResolution | null => {
      const trimmed = href.trim();
      if (!trimmed.startsWith('/')) {
        return null;
      }

      // Never fall back to the author's link text here: it may name an item this viewer can't see.
      if (!data) {
        return { accessible: false, label: 'Loading link…' };
      }

      const cleanPath = trimmed.split(/[?#]/)[0];

      const boardMatch = BOARD_PATH.exec(cleanPath);
      if (boardMatch) {
        const title = data.whiteboards.get(boardMatch[1]);
        return title
          ? { accessible: true, label: title }
          : { accessible: false, label: UNAVAILABLE_ITEM_LABEL };
      }

      const topicPageMatch = TOPIC_PAGE_PATH.exec(cleanPath);
      if (topicPageMatch) {
        const title = data.pages.get(`${topicPageMatch[1]}/${topicPageMatch[2]}`);
        return title
          ? { accessible: true, label: title }
          : { accessible: false, label: UNAVAILABLE_ITEM_LABEL };
      }

      const topicMatch = TOPIC_PATH.exec(cleanPath);
      if (topicMatch) {
        const name = data.topics.get(topicMatch[1]);
        return name
          ? { accessible: true, label: name }
          : { accessible: false, label: UNAVAILABLE_ITEM_LABEL };
      }

      const noteMatch = NOTE_PATH.exec(cleanPath);
      if (noteMatch) {
        const title = data.notes.get(noteMatch[1]);
        return title
          ? { accessible: true, label: title }
          : { accessible: false, label: UNAVAILABLE_ITEM_LABEL };
      }

      const snippetMatch = SNIPPET_PATH.exec(cleanPath);
      if (snippetMatch) {
        const title = data.snippets.get(snippetMatch[1]);
        return title
          ? { accessible: true, label: title }
          : { accessible: false, label: UNAVAILABLE_ITEM_LABEL };
      }

      return null;
    },
    [data],
  );
}
