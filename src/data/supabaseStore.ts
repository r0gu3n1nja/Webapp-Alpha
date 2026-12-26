import type { SupabaseClient } from '@supabase/supabase-js';
import {
  canEdit,
  canTrackProgress,
  canView,
  canViewPage,
  NotOwnerError,
} from '../auth/permissions';
import type {
  Backup,
  DataEnvelope,
  DocumentSummary,
  Note,
  NoteAnchor,
  Page,
  PageFormat,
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
  readLastDocumentId,
  readNotesDrawerOpen,
  writeLastDocumentId,
  writeNotesDrawerOpen,
  writeThemePreference,
} from './envelope';
import { assertHtmlSource, capSearchText, requireHtmlSource } from './htmlDocuments';
import { checkImportImage, MEDIA_MAX_BYTES, MEDIA_NAME, MEDIA_UPLOAD_LIMIT_BYTES, MEDIA_URL_SECONDS, MediaError } from './media';
import type { MediaFile } from './media';
import type { CompressedImage } from '../utils/imageCompress';
import { validateBackup } from './ownerImport';
import type { ImportCounts, ImportTable } from './ownerImport';
import { applyUpdateNote, applyUpdateSnippet, newNote, newSnippet } from './noteSnippetMutations';
import type { UpdateNotePatch, UpdateSnippetPatch } from './noteSnippetMutations';
import { buildTopicProgressSummaries } from './queries';
import { searchRowToResult } from './search';
import type { SearchRow } from './search';
import { CURRENT_SCHEMA_VERSION } from './seed';
import type {
  CreateHtmlPageInput,
  CreateNoteInput,
  CreatePageInput,
  CreateSnippetInput,
  CreateTopicInput,
  CreateWhiteboardInput,
  DataStore,
} from './store';
import {
  applyImportMarkdown,
  applyUpdatePage,
  applyUpdateTopic,
  importedPage,
  newHtmlPage,
  newPage,
  newTopic,
} from './topicMutations';
import type { ImportMarkdownInput, UpdatePagePatch, UpdateTopicPatch } from './topicMutations';
import { applyUpdateWhiteboard, newWhiteboard } from './whiteboardMutations';
import type { UpdateWhiteboardPatch } from './whiteboardMutations';

// --- Rows as PostgREST returns them (see supabase/migrations). owner_id is never written:
// the column defaults to auth.uid(), and RLS only lets the Owner's own rows through.

interface Stamped {
  id: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
}
interface TopicRow extends Stamped {
  name: string;
  description: string;
  color: string;
  icon: TopicIconKey | null;
  sort_order: number;
  visibility: Visibility;
  share_token: string | null;
}
interface PageRow extends Stamped {
  topic_id: string;
  title: string;
  content_md: string;
  sort_order: number;
  visibility: Visibility;
  format: PageFormat;
  cover: string | null;
}
interface NoteRow extends Stamped {
  title: string;
  content_md: string;
  tags: string[];
  topic_id: string | null;
  page_id: string | null;
  anchor: NoteAnchor | null;
}
interface SnippetRow extends Stamped {
  title: string;
  language: string;
  code: string;
  description: string;
  tags: string[];
  topic_id: string | null;
  visibility: Visibility;
  share_token: string | null;
}
interface BoardRow extends Stamped {
  title: string;
  scene?: unknown;
  topic_id: string | null;
  page_id: string | null;
  visibility: Visibility;
  share_token: string | null;
}
interface ProgressRow {
  user_id: string;
  page_id: string;
  completed_at: string;
}

const BOARD_LIST_COLUMNS =
  'id, owner_id, title, topic_id, page_id, visibility, share_token, created_at, updated_at';

/** The library never downloads content_md: page text and HTML search text can be large. */
const DOCUMENT_COLUMNS =
  'id, owner_id, topic_id, title, sort_order, visibility, format, cover, created_at, updated_at';

const base = (r: Stamped) => ({ id: r.id, ownerId: r.owner_id, createdAt: r.created_at, updatedAt: r.updated_at });
const opt = (value: string | null) => value ?? undefined;

export const fromRow = {
  topic: (r: TopicRow): Topic => ({
    ...base(r),
    name: r.name,
    description: r.description,
    color: r.color,
    icon: r.icon ?? undefined,
    order: r.sort_order,
    visibility: r.visibility,
    shareToken: opt(r.share_token),
  }),
  document: (r: Omit<PageRow, 'content_md'>): DocumentSummary => ({
    ...base(r),
    topicId: r.topic_id,
    title: r.title,
    order: r.sort_order,
    visibility: r.visibility,
    format: r.format,
    cover: opt(r.cover),
  }),
  page: (r: PageRow): Page => ({ ...fromRow.document(r), contentMd: r.content_md }),
  note: (r: NoteRow): Note => ({
    ...base(r),
    title: r.title,
    contentMd: r.content_md,
    tags: r.tags,
    topicId: opt(r.topic_id),
    pageId: opt(r.page_id),
    anchor: r.anchor ?? undefined,
  }),
  snippet: (r: SnippetRow): Snippet => ({
    ...base(r),
    title: r.title,
    language: r.language,
    code: r.code,
    description: r.description,
    tags: r.tags,
    topicId: opt(r.topic_id),
    visibility: r.visibility,
    shareToken: opt(r.share_token),
  }),
  // List queries skip the scene (it can be large); only getWhiteboard loads it.
  board: (r: BoardRow): Whiteboard => ({
    ...base(r),
    title: r.title,
    scene: r.scene ?? null,
    topicId: opt(r.topic_id),
    pageId: opt(r.page_id),
    visibility: r.visibility,
    shareToken: opt(r.share_token),
  }),
  progress: (r: ProgressRow): Progress => ({ userId: r.user_id, pageId: r.page_id, completedAt: r.completed_at }),
};

// Writes never send owner_id (database default) or share_token (managed by a trigger).
// updated_at is overwritten by a trigger on update; inserts keep it, so the import keeps history.
export const toRow = {
  topic: (t: Topic) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    color: t.color,
    icon: t.icon ?? null,
    sort_order: t.order,
    visibility: t.visibility,
    created_at: t.createdAt,
    updated_at: t.updatedAt,
  }),
  page: (p: Page) => ({
    id: p.id,
    topic_id: p.topicId,
    title: p.title,
    content_md: p.contentMd,
    sort_order: p.order,
    visibility: p.visibility,
    format: p.format,
    cover: p.cover ?? null,
    created_at: p.createdAt,
    updated_at: p.updatedAt,
  }),
  note: (n: Note) => ({
    id: n.id,
    title: n.title,
    content_md: n.contentMd,
    tags: n.tags,
    topic_id: n.topicId ?? null,
    page_id: n.pageId ?? null,
    anchor: n.anchor ?? null,
    created_at: n.createdAt,
    updated_at: n.updatedAt,
  }),
  snippet: (s: Snippet) => ({
    id: s.id,
    title: s.title,
    language: s.language,
    code: s.code,
    description: s.description,
    tags: s.tags,
    topic_id: s.topicId ?? null,
    visibility: s.visibility,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
  }),
  board: (b: Whiteboard) => ({
    id: b.id,
    title: b.title,
    scene: b.scene,
    topic_id: b.topicId ?? null,
    page_id: b.pageId ?? null,
    visibility: b.visibility,
    created_at: b.createdAt,
    updated_at: b.updatedAt,
  }),
  progress: (p: Progress) => ({ page_id: p.pageId, completed_at: p.completedAt }),
};

function check<T>(result: { data: unknown; error: { message: string } | null }): T {
  if (result.error) {
    throw new Error(result.error.message);
  }
  return result.data as T;
}

function requireViewer(viewer: Viewer): User {
  if (!viewer) {
    throw new Error('Only the workspace owner can make changes.');
  }
  return viewer;
}

function requireEditable<T extends { ownerId: string }>(viewer: Viewer, item: T | undefined, missing: string): T {
  requireViewer(viewer);
  if (!item) {
    throw new Error(missing);
  }
  if (!canEdit(viewer, item)) {
    throw new Error('Only the workspace owner can make changes.');
  }
  return item;
}

function envelopeWith(parts: Partial<DataEnvelope>): DataEnvelope {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    users: [],
    topics: [],
    pages: [],
    notes: [],
    snippets: [],
    whiteboards: [],
    progress: [],
    ...parts,
  };
}

const NOT_AVAILABLE = 'Not available with the Supabase backend.';

// A malformed id (e.g. typed into a URL) is "not found", not a database error.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: string | undefined): value is string => !!value && UUID.test(value);

/**
 * DataStore on the Supabase project. RLS is the real gate (Owner only); the same
 * permissions.ts checks run here too. supabase-js loads only when this store is used.
 */
export class SupabaseStore implements DataStore {
  readonly backend = 'supabase';
  private listeners = new Set<() => void>();
  private client: Promise<SupabaseClient> | undefined;
  /** Signed image URLs by `<scope>:<name>`, reused until 5 minutes before they expire. */
  private signed = new Map<string, { url: string; expires: number }>();

  /** flag = VITE_DATA_BACKEND; anything but 'supabase' (or missing keys) fails every call. */
  constructor(private readonly flag: string) {}

  private db(): Promise<SupabaseClient> {
    this.client ??= this.connect().catch((err: unknown) => {
      this.client = undefined;
      throw err;
    });
    return this.client;
  }

  private async connect(): Promise<SupabaseClient> {
    if (this.flag !== 'supabase') {
      throw new Error(`Unknown VITE_DATA_BACKEND "${this.flag}". Use "local" or "supabase".`);
    }
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) {
      throw new Error('VITE_DATA_BACKEND is "supabase" but VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is missing.');
    }
    const { createClient } = await import('@supabase/supabase-js');
    return createClient(url, key, { auth: { flowType: 'pkce' } });
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  // --- Auth

  async getCurrentUser(): Promise<User | null> {
    const db = await this.db();
    const { data, error } = await db.auth.getSession();
    if (error) {
      throw new Error(error.message);
    }
    const session = data.session;
    if (!session) {
      return null;
    }
    if (!check<boolean>(await db.rpc('is_owner'))) {
      throw new NotOwnerError();
    }
    const email = session.user.email ?? '';
    return { id: session.user.id, name: email.split('@')[0] || 'Owner', email };
  }

  async signIn(email?: string): Promise<void> {
    if (!email) {
      throw new Error('Enter your email address.');
    }
    const db = await this.db();
    // shouldCreateUser: false — the Owner account is created in the dashboard, never by sign-up.
    const { error } = await db.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    });
    if (error) {
      throw new Error(error.message);
    }
  }

  async signOut(): Promise<void> {
    const db = await this.db();
    const { error } = await db.auth.signOut();
    if (error) {
      throw new Error(error.message);
    }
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

  // --- Row helpers

  private async topicRow(id: string): Promise<Topic | undefined> {
    if (!isUuid(id)) {
      return undefined;
    }
    const db = await this.db();
    const row = check<TopicRow | null>(await db.from('topics').select('*').eq('id', id).maybeSingle());
    return row ? fromRow.topic(row) : undefined;
  }

  private async pageRow(topicId: string, pageId: string): Promise<Page | undefined> {
    if (!isUuid(topicId) || !isUuid(pageId)) {
      return undefined;
    }
    const db = await this.db();
    const row = check<PageRow | null>(
      await db.from('pages').select('*').eq('id', pageId).eq('topic_id', topicId).maybeSingle(),
    );
    return row ? fromRow.page(row) : undefined;
  }

  /** The page a note/board links to, so the shared mutation can drop it when the topic changes. */
  private async linkedPages(pageId: string | undefined): Promise<Page[]> {
    if (!isUuid(pageId)) {
      return [];
    }
    const db = await this.db();
    const row = check<PageRow | null>(await db.from('pages').select('*').eq('id', pageId).maybeSingle());
    return row ? [fromRow.page(row)] : [];
  }

  /** Everything; board scenes only when asked (the export), not for progress summaries. */
  private async loadEnvelope(scenes = false): Promise<DataEnvelope> {
    const db = await this.db();
    const [topics, pages, notes, snippets, whiteboards, progress] = await Promise.all([
      db.from('topics').select('*'),
      db.from('pages').select('*'),
      db.from('notes').select('*'),
      db.from('snippets').select('*'),
      db.from('whiteboards').select(scenes ? '*' : BOARD_LIST_COLUMNS),
      db.from('progress').select('*'),
    ]);
    return envelopeWith({
      topics: check<TopicRow[]>(topics).map(fromRow.topic),
      pages: check<PageRow[]>(pages).map(fromRow.page),
      notes: check<NoteRow[]>(notes).map(fromRow.note),
      snippets: check<SnippetRow[]>(snippets).map(fromRow.snippet),
      whiteboards: check<BoardRow[]>(whiteboards).map(fromRow.board),
      progress: check<ProgressRow[]>(progress).map(fromRow.progress),
    });
  }

  // --- Topics

  async getTopics(viewer: Viewer): Promise<Topic[]> {
    if (!viewer) {
      return [];
    }
    const db = await this.db();
    const rows = check<TopicRow[]>(await db.from('topics').select('*').order('sort_order'));
    return rows.map(fromRow.topic).filter((topic) => canView(viewer, topic));
  }

  async getTopic(viewer: Viewer, id: string): Promise<Topic | null> {
    if (!viewer) {
      return null;
    }
    const topic = await this.topicRow(id);
    return topic && canView(viewer, topic) ? topic : null;
  }

  async createTopic(viewer: Viewer, input: CreateTopicInput): Promise<Topic> {
    const owner = requireViewer(viewer);
    const db = await this.db();
    const last = check<{ sort_order: number }[]>(
      await db.from('topics').select('sort_order').order('sort_order', { ascending: false }).limit(1),
    );
    const topic = newTopic(owner, input, (last[0]?.sort_order ?? -1) + 1);
    const row = check<TopicRow>(await db.from('topics').insert(toRow.topic(topic)).select().single());
    this.notify();
    return fromRow.topic(row);
  }

  async updateTopic(viewer: Viewer, topicId: string, patch: UpdateTopicPatch): Promise<Topic> {
    const existing = requireEditable(viewer, await this.topicRow(topicId), 'Topic not found.');
    const { updated } = applyUpdateTopic(envelopeWith({ topics: [existing] }), topicId, patch);
    const db = await this.db();
    const row = check<TopicRow>(
      await db.from('topics').update(toRow.topic(updated)).eq('id', topicId).select().single(),
    );
    this.notify();
    return fromRow.topic(row);
  }

  async deleteTopic(viewer: Viewer, topicId: string): Promise<void> {
    requireViewer(viewer);
    const db = await this.db();
    // Cascades match applyDeleteTopic: pages and their progress go; notes, snippets, boards unlink.
    check(await db.from('topics').delete().eq('id', topicId));
    this.notify();
  }

  // --- Pages

  async getLibrary(viewer: Viewer): Promise<DocumentSummary[]> {
    if (!viewer) {
      return [];
    }
    const db = await this.db();
    const rows = check<Array<Omit<PageRow, 'content_md'>>>(
      await db.from('pages').select(DOCUMENT_COLUMNS).order('created_at', { ascending: false }).order('sort_order'),
    );
    return rows.map(fromRow.document).filter((document) => canView(viewer, document));
  }

  async getPagesByTopic(viewer: Viewer, topicId: string): Promise<Page[]> {
    if (!viewer || !isUuid(topicId)) {
      return [];
    }
    const db = await this.db();
    const [topic, rows] = await Promise.all([
      this.topicRow(topicId),
      db.from('pages').select('*').eq('topic_id', topicId).order('sort_order'),
    ]);
    return check<PageRow[]>(rows)
      .map(fromRow.page)
      .filter((page) => canViewPage(viewer, page, topic));
  }

  async getPage(viewer: Viewer, topicId: string, pageId: string): Promise<Page | null> {
    if (!viewer) {
      return null;
    }
    const [topic, page] = await Promise.all([this.topicRow(topicId), this.pageRow(topicId, pageId)]);
    return page && canViewPage(viewer, page, topic) ? page : null;
  }

  /** Checks the topic of a new page and finds the place after its last one. */
  private async newPageOrder(viewer: Viewer, topicId: string): Promise<number> {
    requireEditable(viewer, await this.topicRow(topicId), 'Select a valid topic before adding a page.');
    const db = await this.db();
    const last = check<{ sort_order: number }[]>(
      await db
        .from('pages')
        .select('sort_order')
        .eq('topic_id', topicId)
        .order('sort_order', { ascending: false })
        .limit(1),
    );
    return (last[0]?.sort_order ?? -1) + 1;
  }

  async createPage(viewer: Viewer, input: CreatePageInput): Promise<Page> {
    const page = newPage(requireViewer(viewer), input, await this.newPageOrder(viewer, input.topicId));
    const db = await this.db();
    const row = check<PageRow>(await db.from('pages').insert(toRow.page(page)).select().single());
    this.notify();
    return fromRow.page(row);
  }

  /** One transaction for page and file. Null when the page id already exists (nothing changes then). */
  private async saveNewHtmlPage(page: Page, source: string): Promise<Page | null> {
    const db = await this.db();
    const row = check<PageRow | null>(
      await db.rpc('save_html_page', { p_page: toRow.page(page), p_source: source, p_replace: false }),
    );
    return row?.id ? fromRow.page(row) : null; // a null row can arrive as an object of nulls
  }

  async createHtmlPage(viewer: Viewer, input: CreateHtmlPageInput): Promise<Page> {
    const order = await this.newPageOrder(viewer, input.topicId);
    assertHtmlSource(input.source);
    const page = await this.saveNewHtmlPage(newHtmlPage(requireViewer(viewer), input, order), input.source);
    if (!page) {
      throw new Error('The document was not saved. Try again.');
    }
    this.notify();
    return page;
  }

  async replaceHtmlFile(
    viewer: Viewer,
    topicId: string,
    pageId: string,
    input: Pick<CreateHtmlPageInput, 'searchText' | 'source'>,
  ): Promise<Page> {
    const existing = requireEditable(viewer, await this.pageRow(topicId, pageId), 'HTML document not found.');
    if (existing.format !== 'html') {
      throw new Error('HTML document not found.');
    }
    assertHtmlSource(input.source);
    const db = await this.db();
    const row = check<PageRow>(
      await db.rpc('save_html_page', {
        p_page: { id: pageId, content_md: capSearchText(input.searchText) },
        p_source: input.source,
        p_replace: true,
      }),
    );
    this.notify();
    return fromRow.page(row);
  }

  /** The file alone; row-level security returns only the Owner's. */
  private async htmlSource(pageId: string): Promise<string | null> {
    const db = await this.db();
    const row = check<{ source: string } | null>(
      await db.from('page_html').select('source').eq('page_id', pageId).maybeSingle(),
    );
    return row?.source ?? null;
  }

  async getHtmlSource(viewer: Viewer, topicId: string, pageId: string): Promise<string | null> {
    const page = await this.getPage(viewer, topicId, pageId);
    return page?.format === 'html' ? this.htmlSource(pageId) : null;
  }

  async updatePage(viewer: Viewer, topicId: string, pageId: string, patch: UpdatePagePatch): Promise<Page> {
    const existing = requireEditable(viewer, await this.pageRow(topicId, pageId), 'Page not found.');
    const { updated } = applyUpdatePage(envelopeWith({ pages: [existing] }), topicId, pageId, patch);
    const db = await this.db();
    const row = check<PageRow>(
      await db.from('pages').update(toRow.page(updated)).eq('id', pageId).eq('topic_id', topicId).select().single(),
    );
    this.notify();
    return fromRow.page(row);
  }

  async deletePage(viewer: Viewer, topicId: string, pageId: string): Promise<void> {
    requireViewer(viewer);
    const db = await this.db();
    // Cascades match applyDeletePage: its progress goes; notes and boards keep their topic.
    check(await db.from('pages').delete().eq('id', pageId).eq('topic_id', topicId));
    this.notify();
  }

  async reorderPages(viewer: Viewer, topicId: string, orderedPageIds: string[]): Promise<void> {
    requireEditable(viewer, await this.topicRow(topicId), 'Topic not found.');
    const db = await this.db();
    // shortcut: one update per page, not atomic; move to an RPC if a half-applied reorder ever matters.
    const results = await Promise.all(
      orderedPageIds.map((id, index) =>
        db.from('pages').update({ sort_order: index }).eq('id', id).eq('topic_id', topicId),
      ),
    );
    results.forEach((result) => check(result));
    this.notify();
  }

  async importMarkdownToTopic(viewer: Viewer, topicId: string, input: ImportMarkdownInput): Promise<Page[]> {
    const owner = requireViewer(viewer);
    const topic = requireEditable(viewer, await this.topicRow(topicId), 'Topic not found.');
    const db = await this.db();
    const pages = check<PageRow[]>(await db.from('pages').select('*').eq('topic_id', topicId)).map(fromRow.page);
    const { createdPages, nextEnvelope } = applyImportMarkdown(
      envelopeWith({ topics: [topic], pages }),
      owner,
      topicId,
      input,
    );
    // shortcut: delete + insert + description are separate requests, not one transaction.
    if (input.mode === 'replace') {
      check(await db.from('pages').delete().eq('topic_id', topicId).eq('format', 'markdown'));
    }
    const rows = createdPages.length
      ? check<PageRow[]>(await db.from('pages').insert(createdPages.map(toRow.page)).select())
      : [];
    if (input.updateDescription) {
      check(await db.from('topics').update({ description: nextEnvelope.topics[0].description }).eq('id', topicId));
    }
    this.notify();
    return rows.map(fromRow.page).sort((a, b) => a.order - b.order);
  }

  // --- Notes

  async getNotes(viewer: Viewer): Promise<Note[]> {
    if (!viewer) {
      return [];
    }
    const db = await this.db();
    const rows = check<NoteRow[]>(await db.from('notes').select('*').order('updated_at', { ascending: false }));
    return rows.map(fromRow.note).filter((note) => canView(viewer, note));
  }

  async getNotesByPage(viewer: Viewer, pageId: string): Promise<Note[]> {
    if (!viewer || !isUuid(pageId)) {
      return [];
    }
    const db = await this.db();
    const rows = check<NoteRow[]>(
      await db.from('notes').select('*').eq('page_id', pageId).order('updated_at', { ascending: false }),
    );
    return rows.map(fromRow.note).filter((note) => canView(viewer, note));
  }

  private async noteRow(id: string): Promise<Note | undefined> {
    if (!isUuid(id)) {
      return undefined;
    }
    const db = await this.db();
    const row = check<NoteRow | null>(await db.from('notes').select('*').eq('id', id).maybeSingle());
    return row ? fromRow.note(row) : undefined;
  }

  async getNote(viewer: Viewer, id: string): Promise<Note | null> {
    if (!viewer) {
      return null;
    }
    const note = await this.noteRow(id);
    return note && canView(viewer, note) ? note : null;
  }

  async createNote(viewer: Viewer, input: CreateNoteInput): Promise<Note> {
    const note = newNote(requireViewer(viewer), input);
    const db = await this.db();
    const row = check<NoteRow>(await db.from('notes').insert(toRow.note(note)).select().single());
    this.notify();
    return fromRow.note(row);
  }

  async updateNote(viewer: Viewer, noteId: string, patch: UpdateNotePatch): Promise<Note> {
    const existing = requireEditable(viewer, await this.noteRow(noteId), 'Note not found.');
    const { updated } = applyUpdateNote(
      envelopeWith({ notes: [existing], pages: await this.linkedPages(existing.pageId) }),
      noteId,
      patch,
    );
    const db = await this.db();
    const row = check<NoteRow>(await db.from('notes').update(toRow.note(updated)).eq('id', noteId).select().single());
    this.notify();
    return fromRow.note(row);
  }

  async deleteNote(viewer: Viewer, noteId: string): Promise<void> {
    requireViewer(viewer);
    const db = await this.db();
    check(await db.from('notes').delete().eq('id', noteId));
    this.notify();
  }

  // --- Snippets

  async getSnippets(viewer: Viewer): Promise<Snippet[]> {
    if (!viewer) {
      return [];
    }
    const db = await this.db();
    const rows = check<SnippetRow[]>(await db.from('snippets').select('*').order('updated_at', { ascending: false }));
    return rows.map(fromRow.snippet).filter((snippet) => canView(viewer, snippet));
  }

  private async snippetRow(id: string): Promise<Snippet | undefined> {
    if (!isUuid(id)) {
      return undefined;
    }
    const db = await this.db();
    const row = check<SnippetRow | null>(await db.from('snippets').select('*').eq('id', id).maybeSingle());
    return row ? fromRow.snippet(row) : undefined;
  }

  async getSnippet(viewer: Viewer, id: string): Promise<Snippet | null> {
    if (!viewer) {
      return null;
    }
    const snippet = await this.snippetRow(id);
    return snippet && canView(viewer, snippet) ? snippet : null;
  }

  async createSnippet(viewer: Viewer, input: CreateSnippetInput): Promise<Snippet> {
    const snippet = newSnippet(requireViewer(viewer), input);
    const db = await this.db();
    const row = check<SnippetRow>(await db.from('snippets').insert(toRow.snippet(snippet)).select().single());
    this.notify();
    return fromRow.snippet(row);
  }

  async updateSnippet(viewer: Viewer, snippetId: string, patch: UpdateSnippetPatch): Promise<Snippet> {
    const existing = requireEditable(viewer, await this.snippetRow(snippetId), 'Snippet not found.');
    const { updated } = applyUpdateSnippet(envelopeWith({ snippets: [existing] }), snippetId, patch);
    const db = await this.db();
    const row = check<SnippetRow>(
      await db.from('snippets').update(toRow.snippet(updated)).eq('id', snippetId).select().single(),
    );
    this.notify();
    return fromRow.snippet(row);
  }

  async deleteSnippet(viewer: Viewer, snippetId: string): Promise<void> {
    requireViewer(viewer);
    const db = await this.db();
    check(await db.from('snippets').delete().eq('id', snippetId));
    this.notify();
  }

  // --- Whiteboards

  async getWhiteboards(viewer: Viewer): Promise<Whiteboard[]> {
    if (!viewer) {
      return [];
    }
    const db = await this.db();
    const rows = check<BoardRow[]>(
      await db.from('whiteboards').select(BOARD_LIST_COLUMNS).order('updated_at', { ascending: false }),
    );
    return rows.map(fromRow.board).filter((board) => canView(viewer, board));
  }

  private async boardRow(id: string): Promise<Whiteboard | undefined> {
    if (!isUuid(id)) {
      return undefined;
    }
    const db = await this.db();
    const row = check<BoardRow | null>(await db.from('whiteboards').select('*').eq('id', id).maybeSingle());
    return row ? fromRow.board(row) : undefined;
  }

  async getWhiteboard(viewer: Viewer, id: string): Promise<Whiteboard | null> {
    if (!viewer) {
      return null;
    }
    const board = await this.boardRow(id);
    return board && canView(viewer, board) ? board : null;
  }

  async createWhiteboard(viewer: Viewer, input: CreateWhiteboardInput): Promise<Whiteboard> {
    const board = newWhiteboard(requireViewer(viewer), input);
    const db = await this.db();
    const row = check<BoardRow>(await db.from('whiteboards').insert(toRow.board(board)).select().single());
    this.notify();
    return fromRow.board(row);
  }

  async updateWhiteboard(viewer: Viewer, whiteboardId: string, patch: UpdateWhiteboardPatch): Promise<Whiteboard> {
    const existing = requireEditable(viewer, await this.boardRow(whiteboardId), 'Whiteboard not found.');
    const { updated } = applyUpdateWhiteboard(
      envelopeWith({ whiteboards: [existing], pages: await this.linkedPages(existing.pageId) }),
      whiteboardId,
      patch,
    );
    const db = await this.db();
    const row = check<BoardRow>(
      await db.from('whiteboards').update(toRow.board(updated)).eq('id', whiteboardId).select().single(),
    );
    this.notify();
    return fromRow.board(row);
  }

  async deleteWhiteboard(viewer: Viewer, whiteboardId: string): Promise<void> {
    requireViewer(viewer);
    const db = await this.db();
    check(await db.from('whiteboards').delete().eq('id', whiteboardId));
    this.notify();
  }

  // --- Progress, search, share links

  async getProgress(viewer: Viewer): Promise<Progress[]> {
    if (!viewer) {
      return [];
    }
    const db = await this.db();
    return check<ProgressRow[]>(await db.from('progress').select('*').eq('user_id', viewer.id)).map(fromRow.progress);
  }

  async togglePageProgress(viewer: Viewer, topicId: string, pageId: string): Promise<boolean> {
    const [topic, page] = await Promise.all([this.topicRow(topicId), this.pageRow(topicId, pageId)]);
    if (!viewer || !page || !canTrackProgress(viewer, page, topic)) {
      throw new Error('You do not have permission to update progress for this page.');
    }
    const db = await this.db();
    const done = check<ProgressRow[]>(
      await db.from('progress').select('*').eq('user_id', viewer.id).eq('page_id', pageId),
    );
    if (done.length > 0) {
      check(await db.from('progress').delete().eq('user_id', viewer.id).eq('page_id', pageId));
    } else {
      check(await db.from('progress').insert({ page_id: pageId }));
    }
    this.notify();
    return done.length === 0;
  }

  async getTopicProgressSummaries(viewer: Viewer): Promise<TopicProgressSummary[]> {
    return viewer ? buildTopicProgressSummaries(await this.loadEnvelope(), viewer) : [];
  }

  async search(viewer: Viewer, query: string): Promise<SearchResult[]> {
    if (!viewer || !query.trim()) {
      return [];
    }
    const db = await this.db();
    return check<SearchRow[]>(await db.rpc('search_workspace', { q: query })).map(searchRowToResult);
  }

  async getDatabaseSize(viewer: Viewer): Promise<number | null> {
    if (!viewer) {
      return null;
    }
    const db = await this.db();
    const size = check<number | string | null>(await db.rpc('database_size'));
    return size === null ? null : Number(size); // bigint may arrive as a string
  }

  // --- Media (Storage bucket `media`; policies in the media migration are the real gate)

  async uploadMedia(viewer: Viewer, image: CompressedImage): Promise<string> {
    requireViewer(viewer);
    if (image.blob.size > MEDIA_MAX_BYTES) {
      throw new MediaError('Images are limited to 2 MB.');
    }
    const used = (await this.listMedia(viewer)).reduce((sum, file) => sum + file.size, 0);
    // shortcut: the 1 GB free-tier quota is checked here only (a storage policy can't see file sizes).
    if (used + image.blob.size > MEDIA_UPLOAD_LIMIT_BYTES) {
      throw new MediaError('Image storage is nearly full (1 GB free tier). Delete unused images in Settings.');
    }
    const name = `${crypto.randomUUID()}.${image.ext}`;
    const db = await this.db();
    const { error } = await db.storage.from('media').upload(name, image.blob, { contentType: image.blob.type, upsert: false, cacheControl: '3600' });
    if (error) {
      throw new MediaError(`The image could not be uploaded: ${error.message}`);
    }
    this.notify();
    return name;
  }

  async getMediaUrls(viewer: Viewer, names: string[]): Promise<Record<string, string>> {
    requireViewer(viewer);
    return this.signMedia('owner', names);
  }

  async getSharedMediaUrls(names: string[]): Promise<Record<string, string>> {
    return this.signMedia('shared', names);
  }

  /** Signed URLs for the names Storage lets this session read; refused names are left out. */
  private async signMedia(scope: string, names: string[]): Promise<Record<string, string>> {
    const valid = [...new Set(names)].filter((name) => MEDIA_NAME.test(name));
    const now = Date.now();
    const urls: Record<string, string> = {};
    const missing: string[] = [];
    for (const name of valid) {
      const cached = this.signed.get(`${scope}:${name}`);
      if (cached && cached.expires - now > 5 * 60 * 1000) {
        urls[name] = cached.url;
      } else {
        missing.push(name);
      }
    }
    if (missing.length > 0) {
      const db = await this.db();
      const { data, error } = await db.storage.from('media').createSignedUrls(missing, MEDIA_URL_SECONDS);
      if (error) {
        throw new Error(error.message);
      }
      for (const item of data ?? []) {
        if (item.path && item.signedUrl && !item.error) {
          urls[item.path] = item.signedUrl;
          this.signed.set(`${scope}:${item.path}`, { url: item.signedUrl, expires: now + MEDIA_URL_SECONDS * 1000 });
        }
      }
    }
    return urls;
  }

  async listMedia(viewer: Viewer): Promise<MediaFile[]> {
    requireViewer(viewer);
    const db = await this.db();
    const rows = check<Array<{ name: string; size: number; created_at: string }>>(await db.rpc('list_media'));
    return rows.map((row) => ({ name: row.name, size: Number(row.size), createdAt: row.created_at }));
  }

  async importMedia(viewer: Viewer, name: string, file: Blob): Promise<boolean> {
    requireViewer(viewer);
    const blob = await checkImportImage(name, file);
    const db = await this.db();
    // upsert false: an existing name is never overwritten (the bucket has no update policy either).
    const { error } = await db.storage.from('media').upload(name, blob, { contentType: blob.type, upsert: false, cacheControl: '3600' });
    if (!error) {
      this.notify();
      return true;
    }
    if (/already exists|duplicate/i.test(error.message)) {
      return false;
    }
    throw new MediaError(`${name} could not be uploaded: ${error.message}`);
  }

  async downloadMedia(viewer: Viewer, name: string): Promise<Blob> {
    requireViewer(viewer);
    if (!MEDIA_NAME.test(name)) {
      throw new MediaError(`Image ${name} was not found.`);
    }
    const db = await this.db();
    const { data, error } = await db.storage.from('media').download(name);
    if (error || !data) {
      throw new MediaError(`Image ${name} could not be downloaded: ${error?.message ?? 'no data'}`);
    }
    return data;
  }

  async exportData(viewer: Viewer): Promise<Backup> {
    requireViewer(viewer);
    const envelope = await this.loadEnvelope(true);
    const htmlSources: Record<string, string> = {};
    // One at a time: a file can be 5 MB.
    for (const page of envelope.pages.filter((item) => item.format === 'html')) {
      htmlSources[page.id] = requireHtmlSource(page, await this.htmlSource(page.id));
    }
    return { ...envelope, htmlSources };
  }

  async deleteMedia(viewer: Viewer, names: string[]): Promise<void> {
    requireViewer(viewer);
    const valid = names.filter((name) => MEDIA_NAME.test(name));
    if (valid.length === 0) {
      return;
    }
    const db = await this.db();
    // Through the Storage API, which removes the file too; deleting rows in SQL would leave the files behind.
    const { error } = await db.storage.from('media').remove(valid);
    if (error) {
      throw new Error(error.message);
    }
    valid.forEach((name) => {
      this.signed.delete(`owner:${name}`);
      this.signed.delete(`shared:${name}`);
    });
    this.notify();
  }

  async getShared(token: string): Promise<SharedView | null> {
    if (!token.trim()) {
      return null;
    }
    const db = await this.db();
    const shared = check<SharedView | null>(await db.rpc('get_shared', { p_token: token }));
    // The anonymous page renders whatever comes back, so accept only the three known shapes.
    const ok =
      (shared?.kind === 'topic' && Array.isArray(shared.pages)) ||
      (shared?.kind === 'snippet' && !!shared.snippet) ||
      (shared?.kind === 'whiteboard' && !!shared.board);
    return ok ? shared : null;
  }

  async getSharedBoard(token: string, boardId: string): Promise<SharedBoard | null> {
    // A malformed uuid is a 400 from the API, not null.
    if (!token.trim() || !isUuid(boardId)) {
      return null;
    }
    const db = await this.db();
    return check<SharedBoard | null>(await db.rpc('get_shared_board', { p_token: token, p_board_id: boardId }));
  }

  async importBackup(viewer: Viewer, data: Backup): Promise<ImportCounts> {
    requireViewer(viewer);
    const problems = validateBackup(data);
    if (problems.length > 0) {
      throw new Error(`Nothing was imported. Fix these first: ${problems.join('; ')}`);
    }
    const db = await this.db();
    const htmlPages = data.pages.filter((page) => page.format === 'html');
    // Parents first. Ids and timestamps are kept, so internal links survive; owner_id and
    // share tokens come from the database. Existing ids are skipped, so a failed run can be re-run.
    // shortcut: one request per table chunk, not one transaction; re-running is the recovery.
    const plan: Array<[ImportTable, object[], number, string]> = [
      ['topics', data.topics.map(toRow.topic), 100, 'id'],
      ['pages', data.pages.filter((page) => page.format !== 'html').map(toRow.page), 100, 'id'],
      ['notes', data.notes.map(toRow.note), 100, 'id'],
      ['snippets', data.snippets.map(toRow.snippet), 100, 'id'],
      ['whiteboards', data.whiteboards.map(toRow.board), 1, 'id'], // scenes can be large
      ['progress', data.progress.map(toRow.progress), 100, 'user_id,page_id'],
    ];
    const counts = {} as ImportCounts;
    for (const [table, rows, size, onConflict] of plan) {
      counts[table] = { sent: rows.length, added: 0 };
      for (let i = 0; i < rows.length; i += size) {
        const added = check<unknown[]>(
          await db.from(table).upsert(rows.slice(i, i + size), { onConflict, ignoreDuplicates: true }).select(),
        );
        counts[table].added += added.length;
      }
      if (table === 'pages') {
        // Each with its file, and before the notes and boards that may point at it.
        for (const page of htmlPages) {
          counts.pages.sent += 1;
          if (await this.saveNewHtmlPage(importedPage(page), data.htmlSources[page.id])) counts.pages.added += 1;
        }
      }
    }
    this.notify();
    return counts;
  }

  async resetDemoData(): Promise<void> {
    throw new Error(NOT_AVAILABLE);
  }

  async recoverUnreadableData(): Promise<void> {
    throw new Error(NOT_AVAILABLE);
  }
}
