import { useCallback } from 'react';
import { dataStore } from '../data/store';
import type { Viewer } from '../types/models';
import { resolveInternalHref } from '../utils/internalLinks';
import type { AccessibleTitleIndex, InternalLinkResolution } from '../utils/internalLinks';
import { useAsyncResource } from './useAsyncResource';

export type InternalLinkResolver = (href: string) => InternalLinkResolution | null;

/**
 * Loads viewer-accessible resource titles through DataStore so internal Markdown links
 * (/boards/:id, /topics/:topicId, /topics/:topicId/:pageId, /notes/:id, /snippets/:id)
 * always display live viewer-accessible titles or "Unavailable item" with no title leaked.
 */
export function useInternalLinkResolver(viewer: Viewer): InternalLinkResolver {
  const { data } = useAsyncResource<AccessibleTitleIndex>(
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

      return resolveInternalHref(trimmed, data);
    },
    [data],
  );
}
