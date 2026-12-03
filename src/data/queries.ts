import { canView, canViewPage } from '../auth/permissions';
import type { DataEnvelope, TopicProgressSummary, Viewer } from '../types/models';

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
