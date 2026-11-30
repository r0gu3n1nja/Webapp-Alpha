import {
  canEdit,
  canTrackProgress,
  canView,
  canViewByShareToken,
  canViewPage,
  canViewPageByShareToken,
  isOwner,
} from '../auth/permissions';
import type {
  Base,
  Friend,
  Note,
  Page,
  Progress,
  SearchResult,
  SessionState,
  SharedResource,
  Snippet,
  ThemeMode,
  Topic,
  TopicIconKey,
  TopicProgressSummary,
  User,
  Viewer,
  Visibility,
  Whiteboard,
} from '../types/models';
import {
  backUpAndReseed,
  readEnvelope,
  readSessionStorage,
  readThemePreference,
  writeEnvelope,
  writeSessionStorage,
  StoredDataError,
  writeThemePreference,
} from './envelope';
import { buildTopicProgressSummaries, runAuthorizedSearch } from './queries';
import { createSeedData } from './seed';
import {
  applyDeleteNote,
  applyDeleteSnippet,
  applyUpdateNote,
  applyUpdateSnippet,
} from './noteSnippetMutations';
import type { UpdateNotePatch, UpdateSnippetPatch } from './noteSnippetMutations';
import {
  applyDeletePage,
  applyDeleteTopic,
  applyImportMarkdown,
  applyReorderPages,
  applyTogglePageProgress,
  applyUpdatePage,
  applyUpdateTopic,
} from './topicMutations';
import type {
  ImportMarkdownInput,
  UpdatePagePatch,
  UpdateTopicPatch,
} from './topicMutations';
import { applyDeleteWhiteboard, applyUpdateWhiteboard } from './whiteboardMutations';
import type { UpdateWhiteboardPatch } from './whiteboardMutations';
import { normalizeSnippetLanguage } from '../utils/snippetLanguages';
import { normalizeTags } from '../utils/tags';

export { StoredDataError };
export type {
  ImportMarkdownInput,
  UpdateNotePatch,
  UpdatePagePatch,
  UpdateSnippetPatch,
  UpdateTopicPatch,
  UpdateWhiteboardPatch,
};

export interface CreateTopicInput {
  name: string;
  description: string;
  color: string;
  icon?: TopicIconKey;
  visibility: Visibility;
}

export interface CreatePageInput {
  topicId: string;
  title: string;
  contentMd?: string;
  visibility?: Visibility;
}

export interface CreateNoteInput {
  title: string;
  contentMd?: string;
  tags?: string[];
  topicId?: string;
  pageId?: string;
  visibility?: Visibility;
}

export interface CreateSnippetInput {
  title: string;
  language?: string;
  code?: string;
  description?: string;
  tags?: string[];
  topicId?: string;
  visibility?: Visibility;
}

export interface CreateWhiteboardInput {
  title: string;
  topicId?: string;
  pageId?: string;
  visibility?: Visibility;
}

export interface DataStore {
  getUsers(): Promise<User[]>;
  getFriends(viewer: Viewer): Promise<Friend[]>;
  getSession(): Promise<SessionState | null>;
  saveSession(session: SessionState): Promise<void>;
  getTheme(): Promise<ThemeMode>;
  saveTheme(theme: ThemeMode): Promise<void>;

  getTopics(viewer: Viewer): Promise<Topic[]>;
  getTopic(viewer: Viewer, id: string): Promise<Topic | null>;
  createTopic(viewer: Viewer, input: CreateTopicInput): Promise<Topic>;
  updateTopic(viewer: Viewer, topicId: string, patch: UpdateTopicPatch): Promise<Topic>;
  deleteTopic(viewer: Viewer, topicId: string): Promise<void>;

  getPagesByTopic(viewer: Viewer, topicId: string): Promise<Page[]>;
  getPage(viewer: Viewer, topicId: string, pageId: string): Promise<Page | null>;
  createPage(viewer: Viewer, input: CreatePageInput): Promise<Page>;
  updatePage(
    viewer: Viewer,
    topicId: string,
    pageId: string,
    patch: UpdatePagePatch,
  ): Promise<Page>;
  deletePage(viewer: Viewer, topicId: string, pageId: string): Promise<void>;
  reorderPages(viewer: Viewer, topicId: string, orderedPageIds: string[]): Promise<void>;
  importMarkdownToTopic(
    viewer: Viewer,
    topicId: string,
    input: ImportMarkdownInput,
  ): Promise<Page[]>;

  getNotes(viewer: Viewer): Promise<Note[]>;
  getNotesByPage(viewer: Viewer, pageId: string): Promise<Note[]>;
  getNote(viewer: Viewer, id: string): Promise<Note | null>;
  createNote(viewer: Viewer, input: CreateNoteInput): Promise<Note>;
  updateNote(viewer: Viewer, noteId: string, patch: UpdateNotePatch): Promise<Note>;
  deleteNote(viewer: Viewer, noteId: string): Promise<void>;

  getSnippets(viewer: Viewer): Promise<Snippet[]>;
  getSnippet(viewer: Viewer, id: string): Promise<Snippet | null>;
  createSnippet(viewer: Viewer, input: CreateSnippetInput): Promise<Snippet>;
  updateSnippet(viewer: Viewer, snippetId: string, patch: UpdateSnippetPatch): Promise<Snippet>;
  deleteSnippet(viewer: Viewer, snippetId: string): Promise<void>;

  getWhiteboards(viewer: Viewer): Promise<Whiteboard[]>;
  getWhiteboard(viewer: Viewer, id: string): Promise<Whiteboard | null>;
  createWhiteboard(viewer: Viewer, input: CreateWhiteboardInput): Promise<Whiteboard>;
  updateWhiteboard(
    viewer: Viewer,
    whiteboardId: string,
    patch: UpdateWhiteboardPatch,
  ): Promise<Whiteboard>;
  deleteWhiteboard(viewer: Viewer, whiteboardId: string): Promise<void>;

  getProgress(viewer: Viewer): Promise<Progress[]>;
  togglePageProgress(viewer: Viewer, topicId: string, pageId: string): Promise<boolean>;
  getTopicProgressSummaries(viewer: Viewer): Promise<TopicProgressSummary[]>;

  getByShareToken(shareToken: string): Promise<SharedResource | null>;
  search(viewer: Viewer, query: string): Promise<SearchResult[]>;
  resetDemoData(viewer: Viewer): Promise<void>;
  /** Only allowed while reads fail with StoredDataError; keeps a backup of the unreadable data. */
  recoverUnreadableData(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

function assertOwner(viewer: Viewer): User {
  if (!viewer || !isOwner(viewer)) {
    throw new Error('Only the workspace owner can make changes.');
  }
  return viewer;
}

/**
 * Store-side twin of the UI's edit gating: missing items fall through to the
 * mutation's own "not found" error.
 */
function assertCanEdit(viewer: Viewer, item: Base | undefined): User {
  const owner = assertOwner(viewer);
  if (item && !canEdit(owner, item)) {
    throw new Error('Only the workspace owner can make changes.');
  }
  return owner;
}

function findTopic(topicId: string): Topic | undefined {
  return readEnvelope().topics.find((item) => item.id === topicId);
}

function findPage(topicId: string, pageId: string): Page | undefined {
  return readEnvelope().pages.find((item) => item.id === pageId && item.topicId === topicId);
}

/** Share tokens are owner-only: anyone else gets the record without one. */
function forViewer<T extends Base>(viewer: Viewer, item: T): T {
  return item.shareToken && !canEdit(viewer, item) ? { ...item, shareToken: undefined } : item;
}

function sortByUpdatedDesc<T extends { updatedAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export class LocalStorageStore implements DataStore {
  private listeners = new Set<() => void>();

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async getUsers(): Promise<User[]> {
    return [...readEnvelope().users];
  }

  async getFriends(viewer: Viewer): Promise<Friend[]> {
    return viewer && isOwner(viewer) ? [...readEnvelope().friends] : [];
  }

  async getSession(): Promise<SessionState | null> {
    return readSessionStorage();
  }

  async saveSession(session: SessionState): Promise<void> {
    writeSessionStorage(session);
  }

  async getTheme(): Promise<ThemeMode> {
    return readThemePreference();
  }

  async saveTheme(theme: ThemeMode): Promise<void> {
    writeThemePreference(theme);
  }

  async getTopics(viewer: Viewer): Promise<Topic[]> {
    return readEnvelope()
      .topics.filter((topic) => canView(viewer, topic))
      .sort((a, b) => a.order - b.order)
      .map((topic) => forViewer(viewer, topic));
  }

  async getTopic(viewer: Viewer, id: string): Promise<Topic | null> {
    const topic = readEnvelope().topics.find((item) => item.id === id);
    return topic && canView(viewer, topic) ? forViewer(viewer, topic) : null;
  }

  async createTopic(viewer: Viewer, input: CreateTopicInput): Promise<Topic> {
    const owner = assertOwner(viewer);
    const envelope = readEnvelope();
    const now = new Date().toISOString();
    const nextOrder = envelope.topics.reduce((max, item) => Math.max(max, item.order), -1) + 1;

    const topic: Topic = {
      id: crypto.randomUUID(),
      ownerId: owner.id,
      visibility: input.visibility,
      shareToken: input.visibility === 'link' ? crypto.randomUUID() : undefined,
      name: input.name.trim(),
      description: input.description.trim(),
      color: input.color,
      icon: input.icon ?? 'shield',
      order: nextOrder,
      createdAt: now,
      updatedAt: now,
    };

    writeEnvelope({ ...envelope, topics: [...envelope.topics, topic] });
    this.notify();
    return topic;
  }

  async updateTopic(
    viewer: Viewer,
    topicId: string,
    patch: UpdateTopicPatch,
  ): Promise<Topic> {
    assertCanEdit(viewer, findTopic(topicId));
    const { nextEnvelope, updated } = applyUpdateTopic(readEnvelope(), topicId, patch);
    writeEnvelope(nextEnvelope);
    this.notify();
    return updated;
  }

  async deleteTopic(viewer: Viewer, topicId: string): Promise<void> {
    assertCanEdit(viewer, findTopic(topicId));
    writeEnvelope(applyDeleteTopic(readEnvelope(), topicId));
    this.notify();
  }

  async getPagesByTopic(viewer: Viewer, topicId: string): Promise<Page[]> {
    const envelope = readEnvelope();
    const topic = envelope.topics.find((item) => item.id === topicId);
    if (!topic || !canView(viewer, topic)) {
      return [];
    }
    return envelope.pages
      .filter((page) => page.topicId === topicId && canViewPage(viewer, page, topic))
      .sort((a, b) => a.order - b.order)
      .map((page) => forViewer(viewer, page));
  }

  async getPage(viewer: Viewer, topicId: string, pageId: string): Promise<Page | null> {
    const envelope = readEnvelope();
    const topic = envelope.topics.find((item) => item.id === topicId);
    const page = envelope.pages.find((item) => item.id === pageId && item.topicId === topicId);
    return page && canViewPage(viewer, page, topic) ? forViewer(viewer, page) : null;
  }

  async createPage(viewer: Viewer, input: CreatePageInput): Promise<Page> {
    const envelope = readEnvelope();
    const topic = envelope.topics.find((item) => item.id === input.topicId);
    const owner = assertCanEdit(viewer, topic);
    if (!topic) {
      throw new Error('Select a valid topic before adding a page.');
    }
    const topicPages = envelope.pages.filter((page) => page.topicId === input.topicId);
    const nextOrder = topicPages.reduce((max, item) => Math.max(max, item.order), -1) + 1;
    const now = new Date().toISOString();
    const visibility = input.visibility ?? topic.visibility;

    const page: Page = {
      id: crypto.randomUUID(),
      ownerId: owner.id,
      topicId: input.topicId,
      visibility,
      shareToken: visibility === 'link' ? crypto.randomUUID() : undefined,
      title: input.title.trim() || 'Untitled page',
      contentMd: input.contentMd ?? '',
      order: nextOrder,
      createdAt: now,
      updatedAt: now,
    };

    writeEnvelope({ ...envelope, pages: [...envelope.pages, page] });
    this.notify();
    return page;
  }

  async updatePage(
    viewer: Viewer,
    topicId: string,
    pageId: string,
    patch: UpdatePagePatch,
  ): Promise<Page> {
    assertCanEdit(viewer, findPage(topicId, pageId));
    const { nextEnvelope, updated } = applyUpdatePage(
      readEnvelope(),
      topicId,
      pageId,
      patch,
    );
    writeEnvelope(nextEnvelope);
    this.notify();
    return updated;
  }

  async deletePage(viewer: Viewer, topicId: string, pageId: string): Promise<void> {
    assertCanEdit(viewer, findPage(topicId, pageId));
    writeEnvelope(applyDeletePage(readEnvelope(), topicId, pageId));
    this.notify();
  }

  async reorderPages(
    viewer: Viewer,
    topicId: string,
    orderedPageIds: string[],
  ): Promise<void> {
    assertCanEdit(viewer, findTopic(topicId));
    writeEnvelope(applyReorderPages(readEnvelope(), topicId, orderedPageIds));
    this.notify();
  }

  async importMarkdownToTopic(
    viewer: Viewer,
    topicId: string,
    input: ImportMarkdownInput,
  ): Promise<Page[]> {
    const owner = assertCanEdit(viewer, findTopic(topicId));
    const { nextEnvelope, createdPages } = applyImportMarkdown(
      readEnvelope(),
      owner,
      topicId,
      input,
    );
    writeEnvelope(nextEnvelope);
    this.notify();
    return createdPages;
  }

  async getNotes(viewer: Viewer): Promise<Note[]> {
    return sortByUpdatedDesc(readEnvelope().notes.filter((note) => canView(viewer, note))).map(
      (note) => forViewer(viewer, note),
    );
  }

  async getNotesByPage(viewer: Viewer, pageId: string): Promise<Note[]> {
    return sortByUpdatedDesc(
      readEnvelope().notes.filter(
        (note) => note.pageId === pageId && canView(viewer, note),
      ),
    ).map((note) => forViewer(viewer, note));
  }

  async getNote(viewer: Viewer, id: string): Promise<Note | null> {
    const note = readEnvelope().notes.find((item) => item.id === id);
    return note && canView(viewer, note) ? forViewer(viewer, note) : null;
  }

  async createNote(viewer: Viewer, input: CreateNoteInput): Promise<Note> {
    const owner = assertOwner(viewer);
    const envelope = readEnvelope();
    const now = new Date().toISOString();
    const visibility = input.visibility ?? 'private';
    const note: Note = {
      id: crypto.randomUUID(),
      ownerId: owner.id,
      visibility,
      shareToken: visibility === 'link' ? crypto.randomUUID() : undefined,
      title: input.title.trim() || 'Untitled note',
      contentMd: input.contentMd ?? '',
      tags: input.tags ? normalizeTags(input.tags) : [],
      topicId: input.topicId,
      pageId: input.pageId,
      createdAt: now,
      updatedAt: now,
    };
    writeEnvelope({ ...envelope, notes: [...envelope.notes, note] });
    this.notify();
    return note;
  }

  async updateNote(viewer: Viewer, noteId: string, patch: UpdateNotePatch): Promise<Note> {
    assertCanEdit(viewer, readEnvelope().notes.find((item) => item.id === noteId));
    const { nextEnvelope, updated } = applyUpdateNote(readEnvelope(), noteId, patch);
    writeEnvelope(nextEnvelope);
    this.notify();
    return updated;
  }

  async deleteNote(viewer: Viewer, noteId: string): Promise<void> {
    assertCanEdit(viewer, readEnvelope().notes.find((item) => item.id === noteId));
    writeEnvelope(applyDeleteNote(readEnvelope(), noteId));
    this.notify();
  }

  async getSnippets(viewer: Viewer): Promise<Snippet[]> {
    return sortByUpdatedDesc(readEnvelope().snippets.filter((item) => canView(viewer, item))).map(
      (item) => forViewer(viewer, item),
    );
  }

  async getSnippet(viewer: Viewer, id: string): Promise<Snippet | null> {
    const snippet = readEnvelope().snippets.find((item) => item.id === id);
    return snippet && canView(viewer, snippet) ? forViewer(viewer, snippet) : null;
  }

  async createSnippet(viewer: Viewer, input: CreateSnippetInput): Promise<Snippet> {
    const owner = assertOwner(viewer);
    const envelope = readEnvelope();
    const now = new Date().toISOString();
    const visibility = input.visibility ?? 'private';
    const snippet: Snippet = {
      id: crypto.randomUUID(),
      ownerId: owner.id,
      visibility,
      shareToken: visibility === 'link' ? crypto.randomUUID() : undefined,
      title: input.title.trim() || 'Untitled snippet',
      language: normalizeSnippetLanguage(input.language ?? 'plaintext'),
      code: input.code ?? '',
      description: input.description ?? '',
      tags: input.tags ? normalizeTags(input.tags) : [],
      topicId: input.topicId,
      createdAt: now,
      updatedAt: now,
    };
    writeEnvelope({ ...envelope, snippets: [...envelope.snippets, snippet] });
    this.notify();
    return snippet;
  }

  async updateSnippet(
    viewer: Viewer,
    snippetId: string,
    patch: UpdateSnippetPatch,
  ): Promise<Snippet> {
    assertCanEdit(viewer, readEnvelope().snippets.find((item) => item.id === snippetId));
    const { nextEnvelope, updated } = applyUpdateSnippet(readEnvelope(), snippetId, patch);
    writeEnvelope(nextEnvelope);
    this.notify();
    return updated;
  }

  async deleteSnippet(viewer: Viewer, snippetId: string): Promise<void> {
    assertCanEdit(viewer, readEnvelope().snippets.find((item) => item.id === snippetId));
    writeEnvelope(applyDeleteSnippet(readEnvelope(), snippetId));
    this.notify();
  }

  async getWhiteboards(viewer: Viewer): Promise<Whiteboard[]> {
    return sortByUpdatedDesc(readEnvelope().whiteboards.filter((item) => canView(viewer, item))).map(
      (item) => forViewer(viewer, item),
    );
  }

  async getWhiteboard(viewer: Viewer, id: string): Promise<Whiteboard | null> {
    const board = readEnvelope().whiteboards.find((item) => item.id === id);
    return board && canView(viewer, board) ? forViewer(viewer, board) : null;
  }

  async createWhiteboard(viewer: Viewer, input: CreateWhiteboardInput): Promise<Whiteboard> {
    const owner = assertOwner(viewer);
    const envelope = readEnvelope();
    const now = new Date().toISOString();
    const visibility = input.visibility ?? 'private';
    const board: Whiteboard = {
      id: crypto.randomUUID(),
      ownerId: owner.id,
      visibility,
      shareToken: visibility === 'link' ? crypto.randomUUID() : undefined,
      title: input.title.trim() || 'Untitled whiteboard',
      scene: { elements: [] }, // no background: the canvas follows the app theme
      topicId: input.topicId,
      pageId: input.pageId,
      createdAt: now,
      updatedAt: now,
    };
    writeEnvelope({ ...envelope, whiteboards: [...envelope.whiteboards, board] });
    this.notify();
    return board;
  }

  async updateWhiteboard(
    viewer: Viewer,
    whiteboardId: string,
    patch: UpdateWhiteboardPatch,
  ): Promise<Whiteboard> {
    assertCanEdit(viewer, readEnvelope().whiteboards.find((item) => item.id === whiteboardId));
    const { nextEnvelope, updated } = applyUpdateWhiteboard(readEnvelope(), whiteboardId, patch);
    writeEnvelope(nextEnvelope);
    this.notify();
    return updated;
  }

  async deleteWhiteboard(viewer: Viewer, whiteboardId: string): Promise<void> {
    assertCanEdit(viewer, readEnvelope().whiteboards.find((item) => item.id === whiteboardId));
    writeEnvelope(applyDeleteWhiteboard(readEnvelope(), whiteboardId));
    this.notify();
  }

  async getProgress(viewer: Viewer): Promise<Progress[]> {
    if (!viewer) {
      return [];
    }
    return readEnvelope().progress.filter((entry) => entry.userId === viewer.id);
  }

  async togglePageProgress(
    viewer: Viewer,
    topicId: string,
    pageId: string,
  ): Promise<boolean> {
    const envelope = readEnvelope();
    const topic = envelope.topics.find((item) => item.id === topicId);
    const page = envelope.pages.find((item) => item.id === pageId && item.topicId === topicId);
    if (!viewer || !page || !canTrackProgress(viewer, page, topic)) {
      throw new Error('You do not have permission to update progress for this page.');
    }

    const { nextEnvelope, completed } = applyTogglePageProgress(envelope, viewer.id, pageId);
    writeEnvelope(nextEnvelope);
    this.notify();
    return completed;
  }

  async getTopicProgressSummaries(viewer: Viewer): Promise<TopicProgressSummary[]> {
    return buildTopicProgressSummaries(readEnvelope(), viewer).map((summary) => ({
      ...summary,
      topic: forViewer(viewer, summary.topic),
      currentPage: summary.currentPage ? forViewer(viewer, summary.currentPage) : null,
    }));
  }

  async getByShareToken(shareToken: string): Promise<SharedResource | null> {
    if (!shareToken.trim()) {
      return null;
    }
    const envelope = readEnvelope();
    const topicById = new Map(envelope.topics.map((item) => [item.id, item]));

    const topic = envelope.topics.find((item) => canViewByShareToken(item, shareToken));
    if (topic) {
      return { kind: 'topic', item: forViewer(null, topic) };
    }
    const page = envelope.pages.find((item) =>
      canViewPageByShareToken(item, topicById.get(item.topicId), shareToken),
    );
    if (page) {
      const parentTopic = topicById.get(page.topicId);
      if (parentTopic) {
        return { kind: 'page', item: forViewer(null, page), topic: forViewer(null, parentTopic) };
      }
    }
    const note = envelope.notes.find((item) => canViewByShareToken(item, shareToken));
    if (note) {
      return { kind: 'note', item: forViewer(null, note) };
    }
    const snippet = envelope.snippets.find((item) => canViewByShareToken(item, shareToken));
    if (snippet) {
      return { kind: 'snippet', item: forViewer(null, snippet) };
    }
    const whiteboard = envelope.whiteboards.find((item) => canViewByShareToken(item, shareToken));
    if (whiteboard) {
      return { kind: 'whiteboard', item: forViewer(null, whiteboard) };
    }
    return null;
  }

  async search(viewer: Viewer, query: string): Promise<SearchResult[]> {
    return runAuthorizedSearch(readEnvelope(), viewer, query);
  }

  async resetDemoData(viewer: Viewer): Promise<void> {
    assertOwner(viewer);
    writeEnvelope(createSeedData());
    this.notify();
  }

  async recoverUnreadableData(): Promise<void> {
    try {
      readEnvelope();
    } catch (err) {
      if (err instanceof StoredDataError) {
        backUpAndReseed();
        this.notify();
        return;
      }
      throw err;
    }
    throw new Error('Saved data is readable; use Reset demo data in Settings instead.');
  }
}

export const dataStore: DataStore = new LocalStorageStore();
