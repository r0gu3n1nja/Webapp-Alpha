import type {
  DataEnvelope,
  Page,
  Topic,
  TopicIconKey,
  User,
  Visibility,
} from '../types/models';

import type { CreatePageInput, CreateTopicInput } from './store';

export function newTopic(owner: User, input: CreateTopicInput, order: number): Topic {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    ownerId: owner.id,
    visibility: input.visibility,
    shareToken: input.visibility === 'link' ? crypto.randomUUID() : undefined,
    name: input.name.trim(),
    description: input.description.trim(),
    color: input.color,
    icon: input.icon ?? 'shield',
    order,
    createdAt: now,
    updatedAt: now,
  };
}

export function newPage(owner: User, input: CreatePageInput, order: number): Page {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    ownerId: owner.id,
    topicId: input.topicId,
    visibility: input.visibility ?? 'private', // also in link topics: the Owner publishes each page
    title: input.title.trim() || 'Untitled page',
    contentMd: input.contentMd ?? '',
    order,
    createdAt: now,
    updatedAt: now,
  };
}

export interface UpdateTopicPatch {
  name?: string;
  description?: string;
  color?: string;
  icon?: TopicIconKey;
  visibility?: Visibility;
}

export interface UpdatePagePatch {
  title?: string;
  contentMd?: string;
  visibility?: Visibility;
}

export interface ImportMarkdownInput {
  mode: 'append' | 'replace';
  description?: string;
  updateDescription: boolean;
  pages: Array<{ title: string; contentMd: string }>;
}

export function applyUpdateTopic(
  envelope: DataEnvelope,
  topicId: string,
  patch: UpdateTopicPatch,
): { nextEnvelope: DataEnvelope; updated: Topic } {
  const existing = envelope.topics.find((item) => item.id === topicId);
  if (!existing) {
    throw new Error('Topic not found.');
  }

  const nextVisibility = patch.visibility ?? existing.visibility;
  const shareToken =
    nextVisibility === 'link'
      ? existing.shareToken ?? crypto.randomUUID()
      : undefined;

  const updated: Topic = {
    ...existing,
    name: patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
    description:
      patch.description !== undefined ? patch.description.trim() : existing.description,
    color: patch.color ?? existing.color,
    icon: patch.icon ?? existing.icon,
    visibility: nextVisibility,
    shareToken,
    updatedAt: new Date().toISOString(),
  };

  return {
    updated,
    nextEnvelope: {
      ...envelope,
      topics: envelope.topics.map((item) => (item.id === topicId ? updated : item)),
    },
  };
}

export function applyDeleteTopic(envelope: DataEnvelope, topicId: string): DataEnvelope {
  const removedPageIds = new Set(
    envelope.pages.filter((page) => page.topicId === topicId).map((page) => page.id),
  );

  const remainingTopics = envelope.topics
    .filter((topic) => topic.id !== topicId)
    .sort((a, b) => a.order - b.order)
    .map((topic, index) => ({ ...topic, order: index }));

  return {
    ...envelope,
    topics: remainingTopics,
    pages: envelope.pages.filter((page) => page.topicId !== topicId),
    progress: envelope.progress.filter((entry) => !removedPageIds.has(entry.pageId)),
    notes: envelope.notes.map((note) =>
      note.topicId === topicId || (note.pageId && removedPageIds.has(note.pageId))
        ? { ...note, topicId: undefined, pageId: undefined }
        : note,
    ),
    snippets: envelope.snippets.map((snippet) =>
      snippet.topicId === topicId ? { ...snippet, topicId: undefined } : snippet,
    ),
    whiteboards: envelope.whiteboards.map((board) =>
      board.topicId === topicId || (board.pageId && removedPageIds.has(board.pageId))
        ? { ...board, topicId: undefined, pageId: undefined }
        : board,
    ),
  };
}

export function applyUpdatePage(
  envelope: DataEnvelope,
  topicId: string,
  pageId: string,
  patch: UpdatePagePatch,
): { nextEnvelope: DataEnvelope; updated: Page } {
  const existing = envelope.pages.find(
    (item) => item.id === pageId && item.topicId === topicId,
  );
  if (!existing) {
    throw new Error('Page not found.');
  }

  const updated: Page = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() || 'Untitled page' : existing.title,
    contentMd: patch.contentMd !== undefined ? patch.contentMd : existing.contentMd,
    visibility: patch.visibility ?? existing.visibility,
    updatedAt: new Date().toISOString(),
  };

  return {
    updated,
    nextEnvelope: {
      ...envelope,
      pages: envelope.pages.map((item) => (item.id === pageId ? updated : item)),
    },
  };
}

export function applyDeletePage(
  envelope: DataEnvelope,
  topicId: string,
  pageId: string,
): DataEnvelope {
  const otherPages = envelope.pages.filter((page) => page.topicId !== topicId);
  const remainingTopicPages = envelope.pages
    .filter((page) => page.topicId === topicId && page.id !== pageId)
    .sort((a, b) => a.order - b.order)
    .map((page, index) => ({ ...page, order: index }));

  return {
    ...envelope,
    pages: [...otherPages, ...remainingTopicPages],
    progress: envelope.progress.filter((entry) => entry.pageId !== pageId),
    notes: envelope.notes.map((note) =>
      note.pageId === pageId ? { ...note, pageId: undefined } : note,
    ),
    whiteboards: envelope.whiteboards.map((board) =>
      board.pageId === pageId ? { ...board, pageId: undefined } : board,
    ),
  };
}

export function applyReorderPages(
  envelope: DataEnvelope,
  topicId: string,
  orderedPageIds: string[],
): DataEnvelope {
  const orderMap = new Map(orderedPageIds.map((id, index) => [id, index]));
  return {
    ...envelope,
    pages: envelope.pages.map((page) => {
      if (page.topicId !== topicId) {
        return page;
      }
      const nextOrder = orderMap.get(page.id);
      return nextOrder !== undefined ? { ...page, order: nextOrder } : page;
    }),
  };
}

export function applyImportMarkdown(
  envelope: DataEnvelope,
  owner: User,
  topicId: string,
  input: ImportMarkdownInput,
): { nextEnvelope: DataEnvelope; createdPages: Page[] } {
  const topic = envelope.topics.find((item) => item.id === topicId);
  if (!topic) {
    throw new Error('Topic not found.');
  }

  const now = new Date().toISOString();
  const existingTopicPages = envelope.pages
    .filter((page) => page.topicId === topicId)
    .sort((a, b) => a.order - b.order);

  const removedPageIds =
    input.mode === 'replace'
      ? new Set(existingTopicPages.map((page) => page.id))
      : new Set<string>();

  const startOrder = input.mode === 'append' ? existingTopicPages.length : 0;

  const createdPages: Page[] = input.pages.map((entry, index) => ({
    id: crypto.randomUUID(),
    ownerId: owner.id,
    topicId,
    visibility: 'private', // the Owner publishes each page explicitly
    title: entry.title.trim() || `Imported page ${index + 1}`,
    contentMd: entry.contentMd,
    order: startOrder + index,
    createdAt: now,
    updatedAt: now,
  }));

  const keptPages =
    input.mode === 'replace'
      ? envelope.pages.filter((page) => page.topicId !== topicId)
      : envelope.pages;

  const nextTopics = envelope.topics.map((item) => {
    if (item.id !== topicId) {
      return item;
    }
    return {
      ...item,
      description:
        input.updateDescription && input.description !== undefined
          ? input.description.trim()
          : item.description,
      updatedAt: now,
    };
  });

  return {
    createdPages,
    nextEnvelope: {
      ...envelope,
      topics: nextTopics,
      pages: [...keptPages, ...createdPages],
      progress:
        removedPageIds.size > 0
          ? envelope.progress.filter((entry) => !removedPageIds.has(entry.pageId))
          : envelope.progress,
    },
  };
}

export function applyTogglePageProgress(
  envelope: DataEnvelope,
  userId: string,
  pageId: string,
): { nextEnvelope: DataEnvelope; completed: boolean } {
  const exists = envelope.progress.some(
    (entry) => entry.userId === userId && entry.pageId === pageId,
  );

  if (exists) {
    return {
      completed: false,
      nextEnvelope: {
        ...envelope,
        progress: envelope.progress.filter(
          (entry) => !(entry.userId === userId && entry.pageId === pageId),
        ),
      },
    };
  }

  return {
    completed: true,
    nextEnvelope: {
      ...envelope,
      progress: [
        ...envelope.progress,
        { userId, pageId, completedAt: new Date().toISOString() },
      ],
    },
  };
}
