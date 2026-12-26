import type {
  DataEnvelope,
  Page,
  Topic,
  TopicIconKey,
  User,
  Visibility,
} from '../types/models';

import { isCover } from '../utils/covers';
import { capSearchText } from './htmlDocuments';
import type { CreateHtmlPageInput, CreatePageInput, CreateTopicInput } from './store';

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
    format: 'markdown',
    cover: isCover(input.cover) ? input.cover : undefined,
    createdAt: now,
    updatedAt: now,
  };
}

/** The page of a new HTML document; its file is saved next to it, not in it. */
export function newHtmlPage(owner: User, input: CreateHtmlPageInput, order: number): Page {
  const { topicId, title, searchText, cover } = input;
  return { ...newPage(owner, { topicId, title, contentMd: capSearchText(searchText), cover }, order), format: 'html' };
}

/** A page from a backup as both stores save it. An HTML document stays private until v2 step 5. */
export function importedPage(page: Page): Page {
  return page.format === 'html' ? { ...page, visibility: 'private', contentMd: capSearchText(page.contentMd) } : page;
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
  if (existing.format === 'html' && patch.contentMd !== undefined && patch.contentMd !== existing.contentMd) {
    throw new Error('An HTML document can\'t be edited here. Replace its file instead.');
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

/** New search text for an HTML document whose file is replaced; title, cover, topic and the rest stay. */
export function applyReplaceHtmlFile(
  envelope: DataEnvelope,
  topicId: string,
  pageId: string,
  searchText: string,
): { nextEnvelope: DataEnvelope; updated: Page } {
  const existing = envelope.pages.find((item) => item.id === pageId && item.topicId === topicId);
  if (existing?.format !== 'html') {
    throw new Error('HTML document not found.');
  }
  const updated: Page = { ...existing, contentMd: capSearchText(searchText), updatedAt: new Date().toISOString() };
  return {
    updated,
    nextEnvelope: { ...envelope, pages: envelope.pages.map((item) => (item.id === pageId ? updated : item)) },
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
  // "Replace" replaces the Markdown pages only: HTML documents can't come from a Markdown file.
  const removedPageIds = new Set(
    input.mode === 'replace'
      ? envelope.pages.filter((page) => page.topicId === topicId && page.format !== 'html').map((page) => page.id)
      : [],
  );
  const keptPages = envelope.pages.filter((page) => !removedPageIds.has(page.id));
  const startOrder = keptPages.reduce((max, page) => (page.topicId === topicId ? Math.max(max, page.order) : max), -1) + 1;

  const createdPages: Page[] = input.pages.map((entry, index) => ({
    id: crypto.randomUUID(),
    ownerId: owner.id,
    topicId,
    visibility: 'private', // the Owner publishes each page explicitly
    title: entry.title.trim() || `Imported page ${index + 1}`,
    contentMd: entry.contentMd,
    order: startOrder + index,
    format: 'markdown',
    createdAt: now,
    updatedAt: now,
  }));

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
