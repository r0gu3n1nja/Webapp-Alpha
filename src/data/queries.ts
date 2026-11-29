import {
  canView,
  canViewPage,
  getEffectivePageVisibility,
} from '../auth/permissions';
import type {
  DataEnvelope,
  SearchResult,
  Topic,
  TopicProgressSummary,
  Viewer,
} from '../types/models';
import { resolveInternalHref, resolveLinkTextForSearch } from '../utils/internalLinks';
import type { AccessibleTitleIndex } from '../utils/internalLinks';
import { UNAVAILABLE_ITEM_LABEL } from '../utils/unavailableItem';

export function buildTopicProgressSummaries(
  envelope: DataEnvelope,
  viewer: Viewer,
): TopicProgressSummary[] {
  const visibleTopics = envelope.topics
    .filter((topic) => canView(viewer, topic))
    .sort((a, b) => a.order - b.order);

  const completedSet = new Set(
    viewer
      ? envelope.progress
          .filter((entry) => entry.userId === viewer.id)
          .map((entry) => entry.pageId)
      : [],
  );

  return visibleTopics.map((topic) => {
    const topicPages = envelope.pages
      .filter((page) => page.topicId === topic.id && canViewPage(viewer, page, topic))
      .sort((a, b) => a.order - b.order);

    const completedPages = topicPages.filter((page) => completedSet.has(page.id)).length;
    const nextUncompletedIndex = topicPages.findIndex((page) => !completedSet.has(page.id));
    const activeIndex =
      topicPages.length === 0
        ? -1
        : nextUncompletedIndex === -1
          ? topicPages.length - 1
          : nextUncompletedIndex;

    return {
      topic,
      totalPages: topicPages.length,
      completedPages,
      currentPage: activeIndex >= 0 ? topicPages[activeIndex] : null,
      currentPageNumber: activeIndex >= 0 ? activeIndex + 1 : 0,
    };
  });
}

function linkedTopicName(topicId: string | undefined, visible: Map<string, Topic>): string | undefined {
  if (!topicId) {
    return undefined;
  }
  return visible.get(topicId)?.name ?? UNAVAILABLE_ITEM_LABEL;
}

/**
 * Searches across all viewer-accessible records.
 * Never attaches an inaccessible parent topic's title to a note, snippet, or whiteboard.
 */
export function runAuthorizedSearch(
  envelope: DataEnvelope,
  viewer: Viewer,
  query: string,
): SearchResult[] {
  const term = query.trim().toLowerCase();
  if (!term || !viewer) {
    return [];
  }

  const visibleTopics = envelope.topics.filter((topic) => canView(viewer, topic));
  const visibleTopicMap = new Map(visibleTopics.map((topic) => [topic.id, topic]));
  const results: SearchResult[] = [];

  // Same titles the renderer's link resolver uses, so search sees exactly the rendered link text.
  const titleIndex: AccessibleTitleIndex = {
    topics: new Map(visibleTopics.map((topic) => [topic.id, topic.name])),
    pages: new Map(
      envelope.pages
        .filter((page) => canViewPage(viewer, page, visibleTopicMap.get(page.topicId)))
        .map((page) => [`${page.topicId}/${page.id}`, page.title]),
    ),
    notes: new Map(envelope.notes.filter((n) => canView(viewer, n)).map((n) => [n.id, n.title])),
    snippets: new Map(envelope.snippets.filter((s) => canView(viewer, s)).map((s) => [s.id, s.title])),
    whiteboards: new Map(envelope.whiteboards.filter((b) => canView(viewer, b)).map((b) => [b.id, b.title])),
  };
  const searchableMarkdown = (markdown: string) =>
    resolveLinkTextForSearch(markdown, (href) => resolveInternalHref(href, titleIndex)).toLowerCase();

  for (const topic of visibleTopics) {
    if (
      topic.name.toLowerCase().includes(term) ||
      topic.description.toLowerCase().includes(term)
    ) {
      results.push({
        id: topic.id,
        type: 'topic',
        title: topic.name,
        subtitle: topic.description,
        href: `/topics/${topic.id}`,
        visibility: topic.visibility,
        updatedAt: topic.updatedAt,
      });
    }
  }

  for (const page of envelope.pages) {
    const topic = visibleTopicMap.get(page.topicId);
    if (!canViewPage(viewer, page, topic) || !topic) {
      continue;
    }
    if (
      page.title.toLowerCase().includes(term) ||
      searchableMarkdown(page.contentMd).includes(term)
    ) {
      results.push({
        id: page.id,
        type: 'page',
        title: page.title,
        subtitle: topic.name,
        href: `/topics/${topic.id}/${page.id}`,
        visibility: getEffectivePageVisibility(page, topic),
        updatedAt: page.updatedAt,
      });
    }
  }

  for (const note of envelope.notes) {
    if (!canView(viewer, note)) {
      continue;
    }
    const matches =
      note.title.toLowerCase().includes(term) ||
      searchableMarkdown(note.contentMd).includes(term) ||
      note.tags.some((tag) => tag.toLowerCase().includes(term));
    if (matches) {
      results.push({
        id: note.id,
        type: 'note',
        title: note.title,
        subtitle: linkedTopicName(note.topicId, visibleTopicMap),
        href: `/notes/${note.id}`,
        visibility: note.visibility,
        updatedAt: note.updatedAt,
      });
    }
  }

  for (const snippet of envelope.snippets) {
    if (!canView(viewer, snippet)) {
      continue;
    }
    const matches =
      snippet.title.toLowerCase().includes(term) ||
      snippet.code.toLowerCase().includes(term) ||
      searchableMarkdown(snippet.description).includes(term) ||
      snippet.language.toLowerCase().includes(term) ||
      snippet.tags.some((tag) => tag.toLowerCase().includes(term));
    if (matches) {
      const topicName = linkedTopicName(snippet.topicId, visibleTopicMap);
      results.push({
        id: snippet.id,
        type: 'snippet',
        title: snippet.title,
        subtitle: topicName ? `${snippet.language} · ${topicName}` : snippet.language,
        href: `/snippets/${snippet.id}`,
        visibility: snippet.visibility,
        updatedAt: snippet.updatedAt,
      });
    }
  }

  for (const board of envelope.whiteboards) {
    if (!canView(viewer, board)) {
      continue;
    }
    if (board.title.toLowerCase().includes(term)) {
      results.push({
        id: board.id,
        type: 'whiteboard',
        title: board.title,
        subtitle: linkedTopicName(board.topicId, visibleTopicMap),
        href: `/boards/${board.id}`,
        visibility: board.visibility,
        updatedAt: board.updatedAt,
      });
    }
  }

  return results;
}
