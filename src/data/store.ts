import {
  canEdit,
  canTrackProgress,
  canView,
  canViewPage,
  isOwner,
} from '../auth/permissions';
import type {
  Backup,
  Base,
  DataEnvelope,
  DocumentSummary,
  Note,
  NoteAnchor,
  Page,
  Progress,
  SearchResult,
  SharedBoard,
  SharedView,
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
  readHtmlSources,
  readLastDocumentId,
  readLocalMedia,
  readSessionStorage,
  readNotesDrawerOpen,
  writeEnvelope,
  writeEnvelopeWithHtml,
  writeLastDocumentId,
  writeLocalMedia,
  writeSessionStorage,
  StoredDataError,
  writeNotesDrawerOpen,
  writeThemePreference,
} from './envelope';
import { assertHtmlSource, requireHtmlSource } from './htmlDocuments';
import { validateBackup } from './ownerImport';
import type { ImportCounts, ImportTable } from './ownerImport';
import { checkImportImage, isMediaShared, MediaError } from './media';
import type { MediaFile } from './media';
import type { CompressedImage } from '../utils/imageCompress';
import { buildTopicProgressSummaries } from './queries';
import { runOwnerSearch, searchRowToResult } from './search';
import { createSeedData } from './seed';
import { buildSharedBoard, buildSharedView } from './sharedView';
import {
  applyDeleteNote,
  applyDeleteSnippet,
  newNote,
  newSnippet,
  applyUpdateNote,
  applyUpdateSnippet,
} from './noteSnippetMutations';
import type { UpdateNotePatch, UpdateSnippetPatch } from './noteSnippetMutations';
import {
  applyDeletePage,
  applyDeleteTopic,
  applyImportMarkdown,
  applyReorderPages,
  applyReplaceHtmlFile,
  applyTogglePageProgress,
  applyUpdatePage,
  applyUpdateTopic,
  importedPage,
  newHtmlPage,
  newPage,
  newTopic,
} from './topicMutations';
import type {
  ImportMarkdownInput,
  UpdatePagePatch,
  UpdateTopicPatch,
} from './topicMutations';
import { SupabaseStore } from './supabaseStore';
import { applyDeleteWhiteboard, applyUpdateWhiteboard, newWhiteboard } from './whiteboardMutations';
import type { UpdateWhiteboardPatch } from './whiteboardMutations';

export { NotOwnerError } from '../auth/permissions';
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
  cover?: string;
}

export interface CreateHtmlPageInput {
  topicId: string;
  title: string;
  /** The visible text, for search only; cut at 200,000 characters. */
  searchText: string;
  /** The uploaded file, stored exactly as it is (untrusted). */
  source: string;
  cover: string;
}

export interface CreateNoteInput {
  title: string;
  contentMd?: string;
  tags?: string[];
  topicId?: string;
  pageId?: string;
  anchor?: NoteAnchor;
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
  readonly backend: 'local' | 'supabase';
  /** The signed-in Owner, or null when signed out. Throws NotOwnerError for any other account. */
  getCurrentUser(): Promise<User | null>;
  /** Local: signs in the demo Owner. Supabase: emails a magic link; the session starts when it is opened. */
  signIn(email?: string): Promise<void>;
  signOut(): Promise<void>;
  saveTheme(theme: ThemeMode): Promise<void>;
  /** The page notes drawer, per device (closed until opened). */
  getNotesDrawerOpen(): Promise<boolean>;
  saveNotesDrawerOpen(open: boolean): Promise<void>;

  /** The document last opened on this device. */
  getLastDocumentId(): Promise<string | null>;
  saveLastDocumentId(id: string): Promise<void>;

  getTopics(viewer: Viewer): Promise<Topic[]>;
  getTopic(viewer: Viewer, id: string): Promise<Topic | null>;
  createTopic(viewer: Viewer, input: CreateTopicInput): Promise<Topic>;
  updateTopic(viewer: Viewer, topicId: string, patch: UpdateTopicPatch): Promise<Topic>;
  deleteTopic(viewer: Viewer, topicId: string): Promise<void>;

  /** Every document of the Owner without its contents, newest first. */
  getLibrary(viewer: Viewer): Promise<DocumentSummary[]>;
  getPagesByTopic(viewer: Viewer, topicId: string): Promise<Page[]>;
  getPage(viewer: Viewer, topicId: string, pageId: string): Promise<Page | null>;
  createPage(viewer: Viewer, input: CreatePageInput): Promise<Page>;
  /** Saves an HTML document and its file together or not at all; always private, last in its topic. */
  createHtmlPage(viewer: Viewer, input: CreateHtmlPageInput): Promise<Page>;
  /** A new file for an HTML document; title, cover and topic stay. */
  replaceHtmlFile(
    viewer: Viewer,
    topicId: string,
    pageId: string,
    input: Pick<CreateHtmlPageInput, 'searchText' | 'source'>,
  ): Promise<Page>;
  /** The file of an HTML document, or null. Untrusted: never render it in the app's own page. */
  getHtmlSource(viewer: Viewer, topicId: string, pageId: string): Promise<string | null>;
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

  /** Owner: stores an already compressed image and returns its file name (`<uuid>.webp|jpg`). */
  uploadMedia(viewer: Viewer, image: CompressedImage): Promise<string>;
  /** Owner: displayable URLs for their images (signed for 1 hour, or data URLs locally); unknown names are left out. */
  getMediaUrls(viewer: Viewer, names: string[]): Promise<Record<string, string>>;
  /** Anyone: URLs for images that something currently shared references; the rest are left out. */
  getSharedMediaUrls(names: string[]): Promise<Record<string, string>>;
  /** Owner: their images with size and upload time. */
  listMedia(viewer: Viewer): Promise<MediaFile[]>;
  deleteMedia(viewer: Viewer, names: string[]): Promise<void>;
  /** Owner: one image's bytes, for the images export. */
  downloadMedia(viewer: Viewer, name: string): Promise<Blob>;
  /** Owner: everything, board scenes and HTML files included, for the JSON and Markdown exports. */
  exportData(viewer: Viewer): Promise<Backup>;

  /** Anonymous: what a share link opens (display fields only), or null. */
  getShared(token: string): Promise<SharedView | null>;
  /** Anonymous: a link board's scene inside the link topic this token opens, or null. */
  getSharedBoard(token: string, boardId: string): Promise<SharedBoard | null>;
  /** Owner-only search (full-text prefix matches, then partial substring matches); others get []. */
  search(viewer: Viewer, query: string): Promise<SearchResult[]>;
  /** Owner: size of the whole database in bytes (Supabase); null locally or for anyone else. */
  getDatabaseSize(viewer: Viewer): Promise<number | null>;
  /** Owner import of a JSON backup or export. Safe to re-run: existing ids are skipped; link items get new tokens. */
  importBackup(viewer: Viewer, data: Backup): Promise<ImportCounts>;
  /** Owner: stores an exported image under its own name (checked by checkImportImage). False if that name exists. */
  importMedia(viewer: Viewer, name: string, file: Blob): Promise<boolean>;
  resetDemoData(viewer: Viewer): Promise<void>;
  /** Only allowed while reads fail with StoredDataError; keeps a backup of the unreadable data. */
  recoverUnreadableData(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

/** Local demo cap on stored image data (data-URL characters), so the demo stays inside localStorage. */
const LOCAL_MEDIA_CAP_CHARS = 3_000_000;

/** Local demo cap on HTML files (characters, all documents together), for the same reason. */
const LOCAL_HTML_CAP_CHARS = 1_500_000;

function assertHtmlFits(sources: Record<string, string>): void {
  if (Object.values(sources).reduce((sum, source) => sum + source.length, 0) > LOCAL_HTML_CAP_CHARS) {
    throw new Error(
      "This browser demo keeps about 1.5 MB of HTML files in all, and this file doesn't fit. Delete an HTML document, or use a smaller file.",
    );
  }
}

/** Saves the envelope and drops the files of pages it no longer has. */
function writeWithoutPages(envelope: DataEnvelope, removedPageIds: string[]): void {
  const sources = readHtmlSources();
  const removed = removedPageIds.filter((id) => id in sources);
  if (removed.length === 0) {
    writeEnvelope(envelope);
    return;
  }
  removed.forEach((id) => delete sources[id]);
  writeEnvelopeWithHtml(envelope, sources);
}

/** Decoded in place: fetch(dataUrl) would need `data:` in a future connect-src. */
function dataUrlToBlob(dataUrl: string): Blob {
  const [head, base64 = ''] = dataUrl.split(',', 2);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: head.slice('data:'.length).split(';')[0] });
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${blob.type};base64,${btoa(binary)}`;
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
function assertCanEdit(viewer: Viewer, item: Pick<Base, 'ownerId'> | undefined): User {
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
function forViewer<T extends Pick<Base, 'ownerId' | 'shareToken'>>(viewer: Viewer, item: T): T {
  return item.shareToken && !canEdit(viewer, item) ? { ...item, shareToken: undefined } : item;
}

function sortByUpdatedDesc<T extends { updatedAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export class LocalStorageStore implements DataStore {
  readonly backend = 'local';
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

  async getCurrentUser(): Promise<User | null> {
    const owner = readEnvelope().users[0] ?? null; // reads first so unreadable data surfaces here
    const session = readSessionStorage();
    if (session === null) {
      // First visit: the demo signs the Owner in automatically.
      if (owner) {
        writeSessionStorage({ userId: owner.id });
      }
      return owner;
    }
    return owner && owner.id === session.userId ? owner : null;
  }

  async signIn(): Promise<void> {
    const owner = readEnvelope().users[0];
    if (!owner) {
      throw new Error('The demo workspace has no Owner profile. Reset demo data to restore it.');
    }
    writeSessionStorage({ userId: owner.id });
  }

  async signOut(): Promise<void> {
    writeSessionStorage({ userId: null });
  }

  async saveTheme(theme: ThemeMode): Promise<void> {
    writeThemePreference(theme);
  }

  async getNotesDrawerOpen(): Promise<boolean> {
    return readNotesDrawerOpen();
  }

  async saveNotesDrawerOpen(open: boolean): Promise<void> {
    writeNotesDrawerOpen(open);
  }

  async getLastDocumentId(): Promise<string | null> {
    return readLastDocumentId();
  }

  async saveLastDocumentId(id: string): Promise<void> {
    writeLastDocumentId(id);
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
    const nextOrder = envelope.topics.reduce((max, item) => Math.max(max, item.order), -1) + 1;
    const topic = newTopic(owner, input, nextOrder);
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
    const envelope = readEnvelope();
    writeWithoutPages(
      applyDeleteTopic(envelope, topicId),
      envelope.pages.filter((page) => page.topicId === topicId).map((page) => page.id),
    );
    this.notify();
  }

  async getLibrary(viewer: Viewer): Promise<DocumentSummary[]> {
    return readEnvelope()
      .pages.filter((page) => canView(viewer, page))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.order - b.order)
      .map(({ contentMd: _contentMd, ...document }) => document);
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

  /** Checks the topic of a new page and finds the place after its last one. */
  private newPagePlace(viewer: Viewer, topicId: string): { envelope: DataEnvelope; owner: User; order: number } {
    const envelope = readEnvelope();
    const topic = envelope.topics.find((item) => item.id === topicId);
    const owner = assertCanEdit(viewer, topic);
    if (!topic) {
      throw new Error('Select a valid topic before adding a page.');
    }
    const topicPages = envelope.pages.filter((page) => page.topicId === topicId);
    return { envelope, owner, order: topicPages.reduce((max, item) => Math.max(max, item.order), -1) + 1 };
  }

  async createPage(viewer: Viewer, input: CreatePageInput): Promise<Page> {
    const { envelope, owner, order } = this.newPagePlace(viewer, input.topicId);
    const page = newPage(owner, input, order);

    writeEnvelope({ ...envelope, pages: [...envelope.pages, page] });
    this.notify();
    return page;
  }

  async createHtmlPage(viewer: Viewer, input: CreateHtmlPageInput): Promise<Page> {
    const { envelope, owner, order } = this.newPagePlace(viewer, input.topicId);
    assertHtmlSource(input.source);
    const page = newHtmlPage(owner, input, order);
    const sources = { ...readHtmlSources(), [page.id]: input.source };
    assertHtmlFits(sources);
    writeEnvelopeWithHtml({ ...envelope, pages: [...envelope.pages, page] }, sources);
    this.notify();
    return page;
  }

  async replaceHtmlFile(
    viewer: Viewer,
    topicId: string,
    pageId: string,
    input: Pick<CreateHtmlPageInput, 'searchText' | 'source'>,
  ): Promise<Page> {
    assertCanEdit(viewer, findPage(topicId, pageId));
    assertHtmlSource(input.source);
    const { nextEnvelope, updated } = applyReplaceHtmlFile(readEnvelope(), topicId, pageId, input.searchText);
    const sources = { ...readHtmlSources(), [pageId]: input.source };
    assertHtmlFits(sources);
    writeEnvelopeWithHtml(nextEnvelope, sources);
    this.notify();
    return updated;
  }

  async getHtmlSource(viewer: Viewer, topicId: string, pageId: string): Promise<string | null> {
    const page = await this.getPage(viewer, topicId, pageId);
    return page?.format === 'html' ? readHtmlSources()[pageId] ?? null : null;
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
    writeWithoutPages(applyDeletePage(readEnvelope(), topicId, pageId), [pageId]);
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
    const note = newNote(owner, input);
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
    const snippet = newSnippet(owner, input);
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
    const board = newWhiteboard(owner, input);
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

  async uploadMedia(viewer: Viewer, image: CompressedImage): Promise<string> {
    assertOwner(viewer);
    const name = `${crypto.randomUUID()}.${image.ext}`;
    await this.storeLocalMedia(name, image.blob);
    return name;
  }

  async importMedia(viewer: Viewer, name: string, file: Blob): Promise<boolean> {
    assertOwner(viewer);
    const blob = await checkImportImage(name, file);
    if (readLocalMedia()[name]) {
      return false;
    }
    await this.storeLocalMedia(name, blob);
    return true;
  }

  private async storeLocalMedia(name: string, blob: Blob): Promise<void> {
    const dataUrl = await blobToDataUrl(blob);
    const media = readLocalMedia();
    const used = Object.values(media).reduce((sum, entry) => sum + entry.dataUrl.length, 0);
    if (used + dataUrl.length > LOCAL_MEDIA_CAP_CHARS) {
      throw new MediaError('The local demo keeps about 3 MB of images. Delete unused images in Settings, or use the Supabase backend.');
    }
    try {
      writeLocalMedia({ ...media, [name]: { dataUrl, size: blob.size, createdAt: new Date().toISOString() } });
    } catch {
      throw new MediaError('Browser storage is full; the image was not saved.');
    }
    this.notify();
  }

  async getMediaUrls(viewer: Viewer, names: string[]): Promise<Record<string, string>> {
    assertOwner(viewer);
    const media = readLocalMedia();
    return Object.fromEntries(names.filter((name) => media[name]).map((name) => [name, media[name].dataUrl]));
  }

  async getSharedMediaUrls(names: string[]): Promise<Record<string, string>> {
    const media = readLocalMedia();
    const envelope = readEnvelope();
    return Object.fromEntries(names.filter((name) => media[name] && isMediaShared(name, envelope)).map((name) => [name, media[name].dataUrl]));
  }

  async listMedia(viewer: Viewer): Promise<MediaFile[]> {
    assertOwner(viewer);
    return Object.entries(readLocalMedia()).map(([name, entry]) => ({ name, size: entry.size, createdAt: entry.createdAt }));
  }

  async downloadMedia(viewer: Viewer, name: string): Promise<Blob> {
    assertOwner(viewer);
    const entry = readLocalMedia()[name];
    if (!entry) {
      throw new MediaError(`Image ${name} was not found.`);
    }
    return dataUrlToBlob(entry.dataUrl);
  }

  async exportData(viewer: Viewer): Promise<Backup> {
    assertOwner(viewer);
    const envelope = readEnvelope();
    const sources = readHtmlSources();
    const htmlPages = envelope.pages.filter((page) => page.format === 'html');
    return {
      ...envelope,
      htmlSources: Object.fromEntries(htmlPages.map((page) => [page.id, requireHtmlSource(page, sources[page.id])])),
    };
  }

  async deleteMedia(viewer: Viewer, names: string[]): Promise<void> {
    assertOwner(viewer);
    const media = readLocalMedia();
    names.forEach((name) => delete media[name]);
    writeLocalMedia(media);
    this.notify();
  }

  async getShared(token: string): Promise<SharedView | null> {
    return buildSharedView(readEnvelope(), token);
  }

  async getSharedBoard(token: string, boardId: string): Promise<SharedBoard | null> {
    return buildSharedBoard(readEnvelope(), token, boardId);
  }

  async search(viewer: Viewer, query: string): Promise<SearchResult[]> {
    return runOwnerSearch(readEnvelope(), viewer, query).map(searchRowToResult);
  }

  async getDatabaseSize(): Promise<number | null> {
    return null;
  }

  async importBackup(viewer: Viewer, data: Backup): Promise<ImportCounts> {
    const owner = assertOwner(viewer);
    const problems = validateBackup(data);
    if (problems.length > 0) {
      throw new Error(`Nothing was imported. Fix these first: ${problems.join('; ')}`);
    }
    const envelope = readEnvelope();
    const counts = {} as ImportCounts;
    // Like the Supabase import: existing ids are skipped, rows become the Owner's, link items get new tokens.
    const merge = <T extends { id: string }>(table: ImportTable, existing: T[], incoming: T[], fix: (item: T) => T): T[] => {
      const ids = new Set(existing.map((item) => item.id));
      const fresh = incoming.filter((item) => !ids.has(item.id)).map(fix);
      counts[table] = { sent: incoming.length, added: fresh.length };
      return [...existing, ...fresh];
    };
    const own = <T extends { ownerId: string }>(item: T): T => ({ ...item, ownerId: owner.id });
    const token = <T extends { ownerId: string; visibility: Visibility; shareToken?: string }>(item: T): T => ({
      ...own(item),
      shareToken: item.visibility === 'link' ? crypto.randomUUID() : undefined,
    });
    const progressKey = (entry: Progress) => `${entry.pageId}`;
    const ownProgress = new Set(envelope.progress.filter((p) => p.userId === owner.id).map(progressKey));
    const freshProgress = data.progress
      .filter((entry) => !ownProgress.has(progressKey(entry)))
      .map((entry) => ({ ...entry, userId: owner.id }));
    counts.progress = { sent: data.progress.length, added: freshProgress.length };

    const next: DataEnvelope = {
      ...envelope,
      topics: merge('topics', envelope.topics, data.topics, token),
      pages: merge('pages', envelope.pages, data.pages, (page) => own(importedPage(page))),
      notes: merge('notes', envelope.notes, data.notes, own),
      snippets: merge('snippets', envelope.snippets, data.snippets, token),
      whiteboards: merge('whiteboards', envelope.whiteboards, data.whiteboards, token),
      progress: [...envelope.progress, ...freshProgress],
    };
    const known = new Set(envelope.pages.map((page) => page.id));
    const freshHtml = data.pages.filter((page) => page.format === 'html' && !known.has(page.id));
    if (freshHtml.length > 0) {
      const sources = { ...readHtmlSources(), ...Object.fromEntries(freshHtml.map((page) => [page.id, data.htmlSources[page.id]])) };
      assertHtmlFits(sources);
      writeEnvelopeWithHtml(next, sources);
    } else {
      writeEnvelope(next);
    }
    this.notify();
    return counts;
  }

  async resetDemoData(viewer: Viewer): Promise<void> {
    assertOwner(viewer);
    writeEnvelopeWithHtml(createSeedData(), {});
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

const backendFlag = import.meta.env.VITE_DATA_BACKEND;

/** Unset or 'local' = this browser. Anything else goes to SupabaseStore, which fails closed on a bad value or missing keys. */
export const dataStore: DataStore =
  backendFlag === undefined || backendFlag === 'local' ? new LocalStorageStore() : new SupabaseStore(backendFlag);
