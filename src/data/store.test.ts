import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Page, User } from '../types/models';
import { DATA_BACKUP_STORAGE_KEY, DATA_STORAGE_KEY, HTML_STORAGE_KEY, PREFS_STORAGE_KEY, migrateEnvelope, readEnvelope, readHtmlSources } from './envelope';
import { toExportJson } from './exportData';
import { parseBackup } from './ownerImport';
import { SEED_OWNER_ID } from './seed';
import { LocalStorageStore, StoredDataError } from './store';

const OWNER: User = { id: SEED_OWNER_ID, name: 'Owner', email: 'owner@example.test' };
// A signed-in account that is not the Owner (possible on Supabase before sign-ups are off).
const STRANGER: User = { id: 'user-stranger', name: 'Stranger', email: 'stranger@example.test' };

let storage: Map<string, string>;
let store: LocalStorageStore;

beforeEach(() => {
  storage = new Map();
  // Tests run in Node; only the localStorage surface envelope.ts uses is needed.
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    },
  });
  store = new LocalStorageStore();
});

function privateTitles() {
  const data = readEnvelope();
  const topicById = new Map(data.topics.map((t) => [t.id, t]));
  return {
    topics: data.topics.filter((t) => t.visibility === 'private').map((t) => t.name),
    pages: data.pages
      .filter((p) => p.visibility === 'private' || topicById.get(p.topicId)?.visibility === 'private')
      .map((p) => p.title),
    notes: data.notes.map((n) => n.title), // notes are never shared
    snippets: data.snippets.filter((s) => s.visibility === 'private').map((s) => s.title),
  };
}

describe('seed bootstrapping', () => {
  it('seeds when the key is absent', async () => {
    expect(storage.has(DATA_STORAGE_KEY)).toBe(false);
    expect((await store.getTopics(OWNER)).length).toBeGreaterThan(0);
    expect(storage.has(DATA_STORAGE_KEY)).toBe(true);
  });

  it('does not re-seed an emptied workspace', async () => {
    const empty = { ...readEnvelope(), topics: [], pages: [], notes: [], snippets: [], whiteboards: [] };
    storage.set(DATA_STORAGE_KEY, JSON.stringify(empty));
    expect(await store.getTopics(OWNER)).toEqual([]);
  });
});

describe('local demo sign-in', () => {
  it('signs the demo Owner in on the first visit, and stays signed out after sign-out', async () => {
    expect((await store.getCurrentUser())?.id).toBe(SEED_OWNER_ID);
    await store.signOut();
    expect(await store.getCurrentUser()).toBeNull();
    expect(await new LocalStorageStore().getCurrentUser()).toBeNull();
    await store.signIn();
    expect((await store.getCurrentUser())?.id).toBe(SEED_OWNER_ID);
  });
});

describe('unreadable stored data', () => {
  for (const [label, raw] of [
    ['invalid JSON', '{not json'],
    ['unknown schema version', JSON.stringify({ schemaVersion: 999 })],
  ]) {
    it(`reports ${label} as StoredDataError and recovers with a backup`, async () => {
      storage.set(DATA_STORAGE_KEY, raw);
      await expect(store.getCurrentUser()).rejects.toBeInstanceOf(StoredDataError);

      await store.recoverUnreadableData();
      expect(storage.get(DATA_BACKUP_STORAGE_KEY)).toBe(raw);
      expect((await store.getTopics(OWNER)).length).toBeGreaterThan(0);
    });
  }

  it('refuses to recover when the data is readable', async () => {
    const before = JSON.stringify(readEnvelope());
    await expect(store.recoverUnreadableData()).rejects.toThrow();
    expect(storage.get(DATA_STORAGE_KEY)).toBe(before);
    expect(storage.has(DATA_BACKUP_STORAGE_KEY)).toBe(false);
  });
});

describe('read filtering', () => {
  it('never returns private items to a signed-in non-owner', async () => {
    const secret = privateTitles();
    expect(secret.topics.length + secret.pages.length + secret.notes.length).toBeGreaterThan(0);

    const topics = await store.getTopics(STRANGER);
    const pages = (await Promise.all(topics.map((t) => store.getPagesByTopic(STRANGER, t.id)))).flat();
    for (const name of secret.topics) expect(topics.map((t) => t.name)).not.toContain(name);
    for (const title of secret.pages) expect(pages.map((p) => p.title)).not.toContain(title);
    for (const title of secret.notes) expect((await store.getNotes(STRANGER)).map((n) => n.title)).not.toContain(title);
    for (const title of secret.snippets) expect((await store.getSnippets(STRANGER)).map((s) => s.title)).not.toContain(title);
  });

  it('returns nothing to an anonymous viewer', async () => {
    expect(await store.getTopics(null)).toEqual([]);
    expect(await store.getNotes(null)).toEqual([]);
    expect(await store.getSnippets(null)).toEqual([]);
    expect(await store.search(null, 'a')).toEqual([]);
  });

  it('returns null for an item fetched directly by a non-owner', async () => {
    const privateNote = readEnvelope().notes[0];
    expect(privateNote).toBeDefined();
    expect(await store.getNote(STRANGER, privateNote!.id)).toBeNull();
    expect(await store.getNote(OWNER, privateNote!.id)).not.toBeNull();
  });

  it('keeps private titles out of a non-owner’s search results', async () => {
    const secret = privateTitles();
    for (const title of [...secret.topics, ...secret.pages, ...secret.notes, ...secret.snippets]) {
      const results = await store.search(STRANGER, title);
      for (const r of results) {
        expect(r.title).not.toBe(title);
        expect(r.subtitle ?? '').not.toContain(title);
      }
    }
  });
});

describe('share tokens are owner-only', () => {
  it('are never included in records returned to a non-owner', async () => {
    const topics = await store.getTopics(STRANGER);
    const records = [
      ...topics,
      ...(await Promise.all(topics.map((t) => store.getPagesByTopic(STRANGER, t.id)))).flat(),
      ...(await store.getNotes(STRANGER)),
      ...(await store.getSnippets(STRANGER)),
      ...(await store.getWhiteboards(STRANGER)),
      ...(await store.getLibrary(STRANGER)),
    ];
    // Link-only model: a signed-in non-owner sees nothing at all, tokens included.
    expect(records).toEqual([]);
  });

  it('are kept for the owner', async () => {
    const topics = await store.getTopics(OWNER);
    expect(topics.find((t) => t.visibility === 'link')?.shareToken).toBeTruthy();
  });

  it('opens only topics, snippets and boards', async () => {
    const topic = await store.createTopic(OWNER, { name: 't', description: '', color: '', visibility: 'link' });
    expect((await store.getShared(topic.shareToken!))?.kind ?? null).toBe('topic');
    const snippet = await store.createSnippet(OWNER, { title: 's', visibility: 'link' });
    expect((await store.getShared(snippet.shareToken!))?.kind ?? null).toBe('snippet');
  });
});

describe('links to items the viewer cannot access', () => {
  it('show "Unavailable item" in search subtitles, never the hidden title', async () => {
    const hidden = readEnvelope().topics.find((t) => t.visibility === 'private')!;
    await store.createNote(OWNER, { title: 'zeta shared note', topicId: hidden.id });
    await store.createSnippet(OWNER, { title: 'zeta shared snippet', language: 'bash', topicId: hidden.id, visibility: 'link' });
    const board = await store.createWhiteboard(OWNER, { title: 'zeta shared board', topicId: hidden.id, visibility: 'link' });
    expect(board.topicId).toBe(hidden.id);

    expect(await store.search(STRANGER, 'zeta shared')).toEqual([]);
    const ownerResults = await store.search(OWNER, 'zeta shared');
    for (const r of ownerResults) expect(r.subtitle).toContain(hidden.name);
  });
});

describe('search on link text', () => {
  it('is Owner-only and matches link text as written (no other viewer can search)', async () => {
    const data = readEnvelope();
    const hiddenTopic = data.topics.find((t) => t.visibility === 'private')!;
    await store.createNote(OWNER, {
      title: 'linkcheck note',
      contentMd: `See [Xyzzy hidden plan](/topics/${hiddenTopic.id}).`,
    });

    expect(await store.search(STRANGER, 'Xyzzy')).toEqual([]);
    expect((await store.search(OWNER, 'Xyzzy')).map((r) => r.title)).toEqual(['linkcheck note']);
  });
});

describe('writes', () => {
  it('rejects edits from non-owners and every write from anonymous viewers', async () => {
    const note = readEnvelope().notes[0];
    for (const viewer of [STRANGER, null]) {
      await expect(store.updateNote(viewer, note.id, { title: 'x' })).rejects.toThrow();
      await expect(store.deleteNote(viewer, note.id)).rejects.toThrow();
    }
    // Local mode has one account; creating needs a signed-in viewer (Supabase RLS covers strangers).
    await expect(store.createNote(null, { title: 'x' })).rejects.toThrow();
    await expect(store.resetDemoData(null)).rejects.toThrow();
    expect(readEnvelope().notes.find((n) => n.id === note.id)?.title).toBe(note.title);
  });

  it('rejects writes from an owner who does not own the item', async () => {
    const intruder: User = { ...OWNER, id: 'another-owner' };
    const data = readEnvelope();
    const topic = data.topics[0];
    const page = data.pages.find((p) => p.topicId === topic.id)!;
    const note = data.notes[0];
    const snippet = data.snippets[0];
    const attempts = [
      store.updateTopic(intruder, topic.id, { name: 'x' }),
      store.deleteTopic(intruder, topic.id),
      store.createPage(intruder, { topicId: topic.id, title: 'x' }),
      store.updatePage(intruder, topic.id, page.id, { title: 'x' }),
      store.deletePage(intruder, topic.id, page.id),
      store.reorderPages(intruder, topic.id, [page.id]),
      store.importMarkdownToTopic(intruder, topic.id, { mode: 'replace', updateDescription: false, pages: [] }),
      store.updateNote(intruder, note.id, { title: 'x' }),
      store.deleteNote(intruder, note.id),
      store.updateSnippet(intruder, snippet.id, { title: 'x' }),
      store.deleteSnippet(intruder, snippet.id),
    ];
    for (const attempt of attempts) await expect(attempt).rejects.toThrow();
    expect(readEnvelope()).toEqual(data);
  });

  it('creates pages private, also in link topics and through Markdown import', async () => {
    const topic = await store.createTopic(OWNER, { name: 't', description: '', color: '', visibility: 'link' });
    const page = await store.createPage(OWNER, { topicId: topic.id, title: 'p' });
    expect(page.visibility).toBe('private');
    expect('shareToken' in page).toBe(false);
    const imported = await store.importMarkdownToTopic(OWNER, topic.id, {
      mode: 'append',
      updateDescription: false,
      pages: [{ title: 'i', contentMd: '' }],
    });
    expect(imported.map((p) => p.visibility)).toEqual(['private']);
  });

  it('issues a share token on entering link and clears it on leaving', async () => {
    const note = await store.createNote(OWNER, { title: 'n' });
    expect('visibility' in note || 'shareToken' in note).toBe(false);

    const snippet = await store.createSnippet(OWNER, { title: 's', visibility: 'link' });
    expect(snippet.shareToken).toBeTruthy();
    expect((await store.updateSnippet(OWNER, snippet.id, { visibility: 'private' })).shareToken).toBeUndefined();

    const topic = await store.createTopic(OWNER, { name: 't', description: '', color: '', visibility: 'link' });
    expect(topic.shareToken).toBeTruthy();
    expect((await store.updateTopic(OWNER, topic.id, { visibility: 'private' })).shareToken).toBeUndefined();
    expect((await store.getShared(topic.shareToken!))?.kind ?? null).toBeNull();
  });

  it('defaults "Save as snippet"-style creates to private', async () => {
    expect((await store.createSnippet(OWNER, { title: 's' })).visibility).toBe('private');
  });

  it('refuses progress on a page the viewer cannot view', async () => {
    const data = readEnvelope();
    const privateTopic = data.topics.find((t) => t.visibility === 'private')!;
    const hiddenPage = data.pages.find((p) => p.topicId === privateTopic.id)!;
    await expect(store.togglePageProgress(STRANGER, hiddenPage.topicId, hiddenPage.id)).rejects.toThrow();
  });
});

describe('share token lookup', () => {
  it('returns nothing for an unknown or empty token', async () => {
    expect((await store.getShared('nope'))?.kind ?? null).toBeNull();
    expect((await store.getShared('  '))?.kind ?? null).toBeNull();
  });
});

describe('whiteboards', () => {
  it('rejects board updates and deletes from non-owners and anonymous viewers', async () => {
    const board = await store.createWhiteboard(OWNER, { title: 'b' });
    const data = readEnvelope();
    for (const viewer of [STRANGER, null]) {
      await expect(store.updateWhiteboard(viewer, board.id, { title: 'x', scene: {} })).rejects.toThrow();
      await expect(store.deleteWhiteboard(viewer, board.id)).rejects.toThrow();
    }
    await expect(store.updateWhiteboard(OWNER, 'missing', { title: 'x' })).rejects.toThrow();
    expect(readEnvelope()).toEqual(data);
  });

  it('issues a share token on entering link, keeps it on edits, clears it on leaving', async () => {
    const board = await store.createWhiteboard(OWNER, { title: 'b' });
    expect(board.shareToken).toBeUndefined();
    const linked = await store.updateWhiteboard(OWNER, board.id, { visibility: 'link' });
    expect(linked.shareToken).toBeTruthy();
    expect((await store.getShared(linked.shareToken!))?.kind ?? null).not.toBeNull();
    expect((await store.getWhiteboard(STRANGER, board.id))?.shareToken).toBeUndefined();
    expect((await store.updateWhiteboard(OWNER, board.id, { title: 'b2' })).shareToken).toBe(linked.shareToken);

    expect((await store.updateWhiteboard(OWNER, board.id, { visibility: 'private' })).shareToken).toBeUndefined();
    expect((await store.getShared(linked.shareToken!))?.kind ?? null).toBeNull();
  });

  it('saves a scene and reads it back unchanged after reload', async () => {
    const board = await store.createWhiteboard(OWNER, { title: 'b' });
    const scene = {
      elements: [{ id: 'r1', type: 'rectangle', x: 10, y: 20, width: 30, height: 40, text: 'Ünïcode 学习' }],
      appState: { viewBackgroundColor: '#123456' },
      files: {},
    };
    await store.updateWhiteboard(OWNER, board.id, { scene, topicId: 'tp', pageId: 'pg' });
    const reloaded = await new LocalStorageStore().getWhiteboard(OWNER, board.id);
    expect(reloaded?.scene).toEqual(scene);
    expect(reloaded?.title).toBe('b');
    expect(reloaded?.topicId).toBe('tp');

    const cleared = await store.updateWhiteboard(OWNER, board.id, { topicId: null, pageId: null });
    expect(cleared.topicId).toBeUndefined();
    expect(cleared.pageId).toBeUndefined();
    expect(cleared.scene).toEqual(scene);
  });

  it('drops the linked page when the topic changes to one the page does not belong to', async () => {
    const data = readEnvelope();
    const page = data.pages[0];
    const otherTopic = data.topics.find((t) => t.id !== page.topicId)!;
    const board = await store.createWhiteboard(OWNER, { title: 'b', topicId: page.topicId, pageId: page.id });

    expect((await store.updateWhiteboard(OWNER, board.id, { topicId: page.topicId })).pageId).toBe(page.id);
    expect((await store.updateWhiteboard(OWNER, board.id, { topicId: otherTopic.id })).pageId).toBeUndefined();

    await store.updateWhiteboard(OWNER, board.id, { topicId: page.topicId, pageId: page.id });
    expect((await store.updateWhiteboard(OWNER, board.id, { topicId: null })).pageId).toBeUndefined();
  });

  it('deletes a board and its share link', async () => {
    const board = await store.createWhiteboard(OWNER, { title: 'b', visibility: 'link' });
    await store.deleteWhiteboard(OWNER, board.id);
    expect(await store.getWhiteboard(OWNER, board.id)).toBeNull();
    expect((await store.getShared(board.shareToken!))?.kind ?? null).toBeNull();
  });
});

describe('schema v1 → v2 (link-only)', () => {
  const v1 = {
    schemaVersion: 1,
    users: [
      { id: 'o', name: 'O', email: 'o@example.test' },
      { id: 'f', name: 'F', email: 'f@example.test', role: 'friend' },
    ],
    friends: [{ id: 'f', name: 'F', email: 'f@example.test' }],
    topics: [
      { id: 't1', ownerId: 'o', visibility: 'friends', shareToken: 'stale', name: 'T1' },
      { id: 't2', ownerId: 'o', visibility: 'link', shareToken: 'tok-t2', name: 'T2' },
    ],
    pages: [{ id: 'p1', ownerId: 'o', topicId: 't2', visibility: 'link', shareToken: 'tok-p1', title: 'P' }],
    notes: [{ id: 'n1', ownerId: 'o', visibility: 'link', shareToken: 'tok-n1', title: 'N', tags: [] }],
    snippets: [{ id: 's1', ownerId: 'o', visibility: 'friends', title: 'S' }],
    whiteboards: [{ id: 'w1', ownerId: 'o', visibility: 'link', shareToken: 'tok-w1', title: 'W' }],
    progress: [
      { userId: 'o', pageId: 'p1', completedAt: 'x' },
      { userId: 'f', pageId: 'p1', completedAt: 'x' },
    ],
  };

  it('turns friends into private, keeps link tokens, drops page/note tokens and friend accounts', () => {
    const v2 = migrateEnvelope(v1);
    expect(v2.schemaVersion).toBe(2);
    expect(v2.users.map((u) => u.id)).toEqual(['o']);
    expect('friends' in v2).toBe(false);
    expect(v2.topics).toMatchObject([
      { id: 't1', visibility: 'private' },
      { id: 't2', visibility: 'link', shareToken: 'tok-t2' },
    ]);
    expect('shareToken' in v2.topics[0]).toBe(false);
    expect(v2.pages[0]).toMatchObject({ visibility: 'link' });
    expect('shareToken' in v2.pages[0]).toBe(false);
    expect('visibility' in v2.notes[0] || 'shareToken' in v2.notes[0]).toBe(false);
    expect(v2.snippets[0].visibility).toBe('private');
    expect(v2.whiteboards[0]).toMatchObject({ visibility: 'link', shareToken: 'tok-w1' });
    expect(v2.progress.map((p) => p.userId)).toEqual(['o']);
    expect(JSON.stringify(v2)).not.toContain('friends');
  });

  it('upgrades stored v1 data on read and writes it back', async () => {
    storage.set(DATA_STORAGE_KEY, JSON.stringify(v1));
    expect((await store.getTopics({ ...OWNER, id: 'o' })).map((t) => t.visibility)).toEqual(['private', 'link']);
    expect(JSON.parse(storage.get(DATA_STORAGE_KEY)!).schemaVersion).toBe(2);
  });
});

describe('device prefs', () => {
  it('keeps theme and notes drawer state when either one is saved', async () => {
    expect(await store.getNotesDrawerOpen()).toBe(false);
    await store.saveNotesDrawerOpen(true);
    await store.saveTheme('dark');
    expect(await store.getNotesDrawerOpen()).toBe(true);
    await store.saveNotesDrawerOpen(false);
    expect(JSON.parse(storage.get(PREFS_STORAGE_KEY) ?? '')).toEqual({ theme: 'dark', notesDrawerOpen: false });
  });

  it('falls back to defaults for unreadable or invalid prefs', async () => {
    storage.set(PREFS_STORAGE_KEY, '{not json');
    expect(await store.getNotesDrawerOpen()).toBe(false);
    storage.set(PREFS_STORAGE_KEY, JSON.stringify({ theme: 'neon', notesDrawerOpen: 1 }));
    expect(await store.getNotesDrawerOpen()).toBe(false);
    storage.set(PREFS_STORAGE_KEY, '{not json');
    await store.saveNotesDrawerOpen(true); // an unreadable value is replaced, not merged
    expect(await store.getNotesDrawerOpen()).toBe(true);
  });
});

describe('note anchors', () => {
  const anchor = { quote: 'quoted', prefix: 'before ', suffix: ' after' };

  it('stores an anchor on create and keeps it through other edits', async () => {
    const page = readEnvelope().pages[0];
    const note = await store.createNote(OWNER, { title: 'n', topicId: page.topicId, pageId: page.id, anchor });
    expect(note.anchor).toEqual(anchor);
    expect((await store.updateNote(OWNER, note.id, { contentMd: 'body' })).anchor).toEqual(anchor);
    expect(readEnvelope().notes.find((n) => n.id === note.id)?.anchor).toEqual(anchor);
  });

  it('re-captures and clears an anchor', async () => {
    const page = readEnvelope().pages[0];
    const note = await store.createNote(OWNER, { title: 'n', topicId: page.topicId, pageId: page.id });
    expect(note.anchor).toBeUndefined();
    expect((await store.updateNote(OWNER, note.id, { anchor })).anchor).toEqual(anchor);
    expect((await store.updateNote(OWNER, note.id, { anchor: null })).anchor).toBeUndefined();
  });

  it('drops the anchor when the note moves to another page or loses its page', async () => {
    const data = readEnvelope();
    const page = data.pages[0];
    const other = data.pages.find((p) => p.topicId === page.topicId && p.id !== page.id)!;
    const note = await store.createNote(OWNER, { title: 'n', topicId: page.topicId, pageId: page.id, anchor });
    expect((await store.updateNote(OWNER, note.id, { pageId: other.id })).anchor).toBeUndefined();
    const again = await store.updateNote(OWNER, note.id, { pageId: page.id, anchor });
    expect((await store.updateNote(OWNER, again.id, { pageId: null })).anchor).toBeUndefined();
  });

  it('refuses malformed anchors (the database constraint, mirrored)', async () => {
    const bad = [
      { ...anchor, quote: '' },
      { ...anchor, quote: 'q'.repeat(1001) },
      { ...anchor, prefix: 'p'.repeat(65) },
      { ...anchor, extra: 'x' },
      { quote: 'q', prefix: '' },
      { ...anchor, suffix: 1 },
    ] as unknown as (typeof anchor)[];
    for (const value of bad) {
      await expect(store.createNote(OWNER, { title: 'n', anchor: value })).rejects.toThrow();
    }
    const note = await store.createNote(OWNER, { title: 'ok', anchor: { quote: 'q'.repeat(1000), prefix: 'p'.repeat(64), suffix: '' } });
    for (const value of bad) await expect(store.updateNote(OWNER, note.id, { anchor: value })).rejects.toThrow();
    expect(readEnvelope().notes.find((n) => n.id === note.id)?.anchor?.quote).toHaveLength(1000);
  });

  it('drops a malformed stored anchor but keeps the note', () => {
    const data = readEnvelope();
    const raw = { ...data, notes: [{ ...data.notes[0], anchor: { quote: '' } }, { ...data.notes[1], anchor }] };
    const migrated = migrateEnvelope(JSON.parse(JSON.stringify(raw)));
    expect(migrated.notes[0].id).toBe(data.notes[0].id);
    expect('anchor' in migrated.notes[0]).toBe(false);
    expect(migrated.notes[1].anchor).toEqual(anchor);
  });
});

describe('local media (demo)', () => {
  const N = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}.webp`;
  const webp = (size: number) => ({ blob: new Blob([new Uint8Array(size)], { type: 'image/webp' }), ext: 'webp' as const });

  it('stores, lists, serves and deletes the Owner\'s images', async () => {
    const name = await store.uploadMedia(OWNER, webp(10));
    expect(name).toMatch(/^[0-9a-f-]{36}\.webp$/);
    expect(await store.listMedia(OWNER)).toEqual([{ name, size: 10, createdAt: expect.any(String) }]);
    const urls = await store.getMediaUrls(OWNER, [name, N(99)]);
    expect(Object.keys(urls)).toEqual([name]);
    expect(urls[name]).toBe(`data:image/webp;base64,${btoa('\0'.repeat(10))}`);
    await store.deleteMedia(OWNER, [name]);
    expect(await store.listMedia(OWNER)).toEqual([]);
  });

  it('downloads an image back byte for byte, and exports everything for the Owner', async () => {
    const bytes = new Uint8Array([0, 1, 2, 200, 255]);
    const name = await store.uploadMedia(OWNER, { blob: new Blob([bytes], { type: 'image/webp' }), ext: 'webp' });
    const blob = await store.downloadMedia(OWNER, name);
    expect(blob.type).toBe('image/webp');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
    await expect(store.downloadMedia(OWNER, N(98))).rejects.toThrow('was not found');
    expect((await store.exportData(OWNER)).whiteboards.some((b) => b.scene !== null)).toBe(true);
  });

  it('refuses a signed-out viewer (Supabase RLS also refuses strangers)', async () => {
    await expect(store.downloadMedia(null, N(1))).rejects.toThrow();
    await expect(store.exportData(null)).rejects.toThrow();
    await expect(store.uploadMedia(null, webp(10))).rejects.toThrow();
    await expect(store.listMedia(null)).rejects.toThrow();
    await expect(store.getMediaUrls(null, [])).rejects.toThrow();
    await expect(store.deleteMedia(null, [])).rejects.toThrow();
  });

  it('serves anonymous viewers only images that something shared references', async () => {
    const shared = await store.uploadMedia(OWNER, webp(10));
    const hidden = await store.uploadMedia(OWNER, webp(10));
    const topic = await store.createTopic(OWNER, { name: 'T', description: '', color: '#14B8A6', visibility: 'link' });
    const page = await store.createPage(OWNER, { topicId: topic.id, title: 'P', contentMd: `![a](media:${shared})` });
    await store.updatePage(OWNER, topic.id, page.id, { visibility: 'link' });
    await store.createNote(OWNER, { title: 'n', contentMd: `![b](media:${hidden})` });
    expect(Object.keys(await store.getSharedMediaUrls([shared, hidden]))).toEqual([shared]);
    await store.updatePage(OWNER, topic.id, page.id, { visibility: 'private' });
    expect(await store.getSharedMediaUrls([shared, hidden])).toEqual({});
  });

  it('keeps the demo under about 3 MB of image data', async () => {
    await store.uploadMedia(OWNER, webp(1_500_000)); // ≈ 2 M data-URL characters
    await expect(store.uploadMedia(OWNER, webp(1_500_000))).rejects.toThrow('about 3 MB');
    expect(await store.listMedia(OWNER)).toHaveLength(1);
  });
});

describe('import (local demo)', () => {
  const webpBytes = (size = 20) => {
    const bytes = new Uint8Array(size);
    bytes.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
    bytes.set([...'WEBP'].map((c) => c.charCodeAt(0)), 8);
    return new Blob([bytes]);
  };
  const NAME = '00000000-0000-4000-8000-000000000042.webp';

  it('imports an export from another workspace once: Owner rows, new link tokens, re-run adds nothing', async () => {
    const source = readEnvelope();
    const parsed = parseBackup(toExportJson(source));
    const backup = { ...parsed, topics: parsed.topics.map((t) => ({ ...t, ownerId: 'someone-else' })) };
    storage.clear(); // a different browser: fresh seed with other ids
    store = new LocalStorageStore();
    const before = readEnvelope();

    const counts = await store.importBackup(OWNER, backup);
    expect(counts.topics).toEqual({ sent: source.topics.length, added: source.topics.length });
    expect(counts.pages.added).toBe(source.pages.length);
    const after = readEnvelope();
    expect(after.topics).toHaveLength(before.topics.length + source.topics.length);
    const imported = after.topics.filter((t) => source.topics.some((s) => s.id === t.id));
    expect(imported.every((t) => t.ownerId === OWNER.id)).toBe(true);
    for (const t of imported) {
      const original = source.topics.find((s) => s.id === t.id)!;
      expect(t.shareToken ? 'link' : 'private').toBe(t.visibility);
      if (t.shareToken) expect(t.shareToken).not.toBe(original.shareToken);
    }

    const again = await store.importBackup(OWNER, backup);
    expect(Object.values(again).every((c) => c.added === 0)).toBe(true);
  });

  it('refuses invalid backups and anyone but the Owner', async () => {
    const backup = parseBackup(toExportJson(readEnvelope()));
    await expect(store.importBackup(null, backup)).rejects.toThrow();
    await expect(store.importBackup(OWNER, { ...backup, pages: [{ ...backup.pages[0], topicId: 'missing' }] })).rejects.toThrow('Nothing was imported');
  });

  it('imports images under their own names, skipping names that exist', async () => {
    expect(await store.importMedia(OWNER, NAME, webpBytes())).toBe(true);
    expect(await store.importMedia(OWNER, NAME, webpBytes())).toBe(false);
    const files = await store.listMedia(OWNER);
    expect(files.map((f) => f.name)).toEqual([NAME]);
    expect((await store.downloadMedia(OWNER, NAME)).type).toBe('image/webp');
  });

  it('checks image names, sizes and bytes, and the viewer', async () => {
    await expect(store.importMedia(OWNER, 'photo.webp', webpBytes())).rejects.toThrow('not an exported image name');
    await expect(store.importMedia(OWNER, NAME.replace('.webp', '.jpg'), webpBytes())).rejects.toThrow('not a JPEG');
    await expect(store.importMedia(OWNER, NAME, new Blob(['<html>not an image</html>']))).rejects.toThrow('not a WebP');
    await expect(store.importMedia(OWNER, NAME, webpBytes(2 * 1024 * 1024 + 1))).rejects.toThrow('larger than 2 MB');
    await expect(store.importMedia(null, NAME, webpBytes())).rejects.toThrow();
    expect(await store.listMedia(OWNER)).toEqual([]);
  });
});

describe('documents (local demo)', () => {
  const SOURCE = '\uFEFF<!doctype html>\r\n<title>T</title>\r\n<p>\u{1F600} caf\u00e9</p>\n';
  const newTopic = (name = 'Docs') => store.createTopic(OWNER, { name, description: '', color: '#14B8A6', visibility: 'link' });
  const addHtml = (topicId: string, source = SOURCE, title = 'Doc'): Promise<Page> =>
    store.createHtmlPage(OWNER, { topicId, title, searchText: 'visible words', source, cover: 'flow-1' });

  /** Makes writes to one key fail the way a full browser does. */
  function fillStorage(failingKey: string) {
    window.localStorage.setItem = (key, value) => {
      if (key === failingKey) throw new DOMException('full', 'QuotaExceededError');
      storage.set(key, value);
    };
  }

  it('lists the Owner\'s documents newest first, without contents', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const topic = await newTopic();
      vi.setSystemTime(Date.now() + 60_000);
      const page = await store.createPage(OWNER, { topicId: topic.id, title: 'P', contentMd: 'MARKER', cover: 'map-2' });
      vi.setSystemTime(Date.now() + 60_000);
      const html = await addHtml(topic.id);
      const library = await store.getLibrary(OWNER);
      expect(library.slice(0, 2)).toMatchObject([
        { id: html.id, format: 'html', cover: 'flow-1', topicId: topic.id },
        { id: page.id, format: 'markdown', cover: 'map-2' },
      ]);
      expect(library).toHaveLength(readEnvelope().pages.length);
      expect(library.some((document) => 'contentMd' in document)).toBe(false);
      expect(await store.getLibrary(STRANGER)).toEqual([]);
      expect(await store.getLibrary(null)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('creates an HTML document: private, last in its topic, file kept exactly and apart', async () => {
    const topic = await newTopic();
    const first = await store.createPage(OWNER, { topicId: topic.id, title: 'P' });
    expect(first.format).toBe('markdown');
    const page = await addHtml(topic.id);
    expect(page).toMatchObject({ format: 'html', visibility: 'private', order: first.order + 1, contentMd: 'visible words', cover: 'flow-1' });
    expect(await store.getHtmlSource(OWNER, topic.id, page.id)).toBe(SOURCE);
    expect(storage.get(DATA_STORAGE_KEY)).not.toContain('<!doctype');
    for (const viewer of [STRANGER, null]) {
      expect(await store.getHtmlSource(viewer, topic.id, page.id)).toBeNull();
      await expect(store.createHtmlPage(viewer, { topicId: topic.id, title: 'x', searchText: '', source: 'x', cover: 'flow-1' })).rejects.toThrow();
      await expect(store.replaceHtmlFile(viewer, topic.id, page.id, { searchText: '', source: 'x' })).rejects.toThrow();
    }
    expect(await store.getHtmlSource(OWNER, 'other-topic', page.id)).toBeNull();
    expect(await store.getHtmlSource(OWNER, topic.id, first.id)).toBeNull();
    await expect(addHtml(topic.id, 'a\0b')).rejects.toThrow('null character');
    await expect(addHtml('missing')).rejects.toThrow('valid topic');
  });

  it('caps the search text at 200,000 characters without halving an emoji', async () => {
    const topic = await newTopic();
    const searchText = `${'a'.repeat(199_999)}\u{1F600}b`;
    const page = await store.createHtmlPage(OWNER, { topicId: topic.id, title: 'T', searchText, source: 'x', cover: 'flow-1' });
    expect(page.contentMd === `${'a'.repeat(199_999)}\u{1F600}`).toBe(true);
    const replaced = await store.replaceHtmlFile(OWNER, topic.id, page.id, { searchText: 'b'.repeat(200_001), source: 'y' });
    expect(replaced.contentMd).toHaveLength(200_000);
  });

  it('replaces the file and search text only', async () => {
    const topic = await newTopic();
    const page = await addHtml(topic.id);
    const updated = await store.replaceHtmlFile(OWNER, topic.id, page.id, { searchText: 'new words', source: '<p>new</p>' });
    expect(updated).toEqual({ ...page, contentMd: 'new words', updatedAt: expect.any(String) });
    expect(await store.getHtmlSource(OWNER, topic.id, page.id)).toBe('<p>new</p>');
    const markdown = await store.createPage(OWNER, { topicId: topic.id, title: 'P' });
    await expect(store.replaceHtmlFile(OWNER, topic.id, markdown.id, { searchText: '', source: 'x' })).rejects.toThrow('HTML document not found');
    expect(readHtmlSources()).toEqual({ [page.id]: '<p>new</p>' });
  });

  it('can be renamed, but its search text is not editable and it has no progress', async () => {
    const topic = await newTopic();
    const page = await addHtml(topic.id);
    expect((await store.updatePage(OWNER, topic.id, page.id, { title: 'New' })).title).toBe('New');
    await expect(store.updatePage(OWNER, topic.id, page.id, { contentMd: 'x' })).rejects.toThrow('HTML document');
    await expect(store.togglePageProgress(OWNER, topic.id, page.id)).rejects.toThrow();
    expect(readEnvelope().progress.some((entry) => entry.pageId === page.id)).toBe(false);
  });

  it('removes the file with its page, its topic, or a reset, and leaves other files', async () => {
    const [one, two] = [await newTopic('one'), await newTopic('two')];
    const [a, b, c] = [await addHtml(one.id, 'a'), await addHtml(one.id, 'b'), await addHtml(two.id, 'c')];
    await store.deletePage(OWNER, one.id, a.id);
    expect(readHtmlSources()).toEqual({ [b.id]: 'b', [c.id]: 'c' });
    await store.deleteTopic(OWNER, one.id);
    expect(readHtmlSources()).toEqual({ [c.id]: 'c' });
    await store.resetDemoData(OWNER);
    expect(readHtmlSources()).toEqual({});
  });

  it('keeps the files when unreadable data is recovered', async () => {
    const page = await addHtml((await newTopic()).id);
    storage.set(DATA_STORAGE_KEY, '{not json');
    await store.recoverUnreadableData();
    expect(readHtmlSources()).toEqual({ [page.id]: SOURCE });
  });

  it('does not count files left without a page against the limit, and keeps them', async () => {
    const old = await addHtml((await newTopic()).id, 'a'.repeat(1_400_000));
    storage.set(DATA_STORAGE_KEY, '{not json');
    await store.recoverUnreadableData();
    const topic = await newTopic();
    const page = await addHtml(topic.id, 'b'.repeat(200_000));
    await store.replaceHtmlFile(OWNER, topic.id, page.id, { searchText: '', source: 'c'.repeat(200_000) });
    expect(Object.keys(readHtmlSources())).toEqual([old.id, page.id]);
    await expect(addHtml(topic.id, 'd'.repeat(1_300_001))).rejects.toThrow('about 1.5 MB');
    fillStorage(HTML_STORAGE_KEY);
    await expect(addHtml(topic.id)).rejects.toThrow('The demo storage in this browser is full. Nothing was saved.');
  });

  it('gives a plain message when there is no room to back up unreadable data', async () => {
    storage.set(DATA_STORAGE_KEY, '{not json');
    fillStorage(DATA_BACKUP_STORAGE_KEY);
    await expect(store.recoverUnreadableData()).rejects.toThrow('storage in this browser is full');
    expect(storage.get(DATA_STORAGE_KEY)).toBe('{not json');
  });

  it('refuses files over 1,500,000 characters in all and changes nothing', async () => {
    const topic = await newTopic();
    const page = await addHtml(topic.id, 'a'.repeat(1_000_000));
    const before = new Map(storage);
    await expect(addHtml(topic.id, 'b'.repeat(500_001))).rejects.toThrow('about 1.5 MB');
    await expect(store.replaceHtmlFile(OWNER, topic.id, page.id, { searchText: '', source: 'c'.repeat(1_500_001) })).rejects.toThrow('about 1.5 MB');
    expect([...storage].every(([key, value]) => before.get(key) === value)).toBe(true);
    await addHtml(topic.id, 'b'.repeat(500_000));
  });

  it('puts the old files back when the page data does not fit, with a plain message', async () => {
    const topic = await newTopic();
    const before = new Map(storage);
    fillStorage(DATA_STORAGE_KEY);
    await expect(addHtml(topic.id)).rejects.toThrow('storage in this browser is full');
    expect(storage).toEqual(before); // no key left behind for the first document either

    window.localStorage.setItem = (key, value) => void storage.set(key, value);
    const page = await addHtml(topic.id);
    const saved = new Map(storage);
    fillStorage(DATA_STORAGE_KEY);
    await expect(store.replaceHtmlFile(OWNER, topic.id, page.id, { searchText: 'x', source: 'x' })).rejects.toThrow('is full');
    await expect(store.deletePage(OWNER, topic.id, page.id)).rejects.toThrow('is full');
    fillStorage(HTML_STORAGE_KEY);
    await expect(addHtml(topic.id)).rejects.toThrow('is full');
    expect(storage).toEqual(saved);
  });

  it('keeps HTML documents when a Markdown import replaces the pages', async () => {
    const topic = await newTopic();
    const old = await store.createPage(OWNER, { topicId: topic.id, title: 'Old' });
    const html = await addHtml(topic.id);
    const imported = await store.importMarkdownToTopic(OWNER, topic.id, {
      mode: 'replace', updateDescription: false, pages: [{ title: 'I1', contentMd: '' }, { title: 'I2', contentMd: '' }],
    });
    const pages = await store.getPagesByTopic(OWNER, topic.id);
    expect(pages.map((p) => p.title)).toEqual(['Doc', 'I1', 'I2']);
    expect(imported.every((p) => p.format === 'markdown')).toBe(true);
    expect(pages.some((p) => p.id === old.id)).toBe(false);
    expect(await store.getHtmlSource(OWNER, topic.id, html.id)).toBe(SOURCE);
  });

  it('exports and imports format, cover and file unchanged; existing documents are skipped', async () => {
    const topic = await newTopic();
    const page = await addHtml(topic.id);
    const markdown = await store.createPage(OWNER, { topicId: topic.id, title: 'P', contentMd: 'x', cover: 'queue-6' });
    const backup = parseBackup(toExportJson(await store.exportData(OWNER)));

    await store.replaceHtmlFile(OWNER, topic.id, page.id, { searchText: '', source: 'changed since' });
    expect((await store.importBackup(OWNER, backup)).pages.added).toBe(0);
    expect(await store.getHtmlSource(OWNER, topic.id, page.id)).toBe('changed since');

    storage.clear();
    await store.importBackup(OWNER, backup);
    expect(await store.getPage(OWNER, topic.id, page.id)).toEqual(page);
    expect((await store.getPage(OWNER, topic.id, markdown.id))?.cover).toBe('queue-6');
    expect(await store.getHtmlSource(OWNER, topic.id, page.id)).toBe(SOURCE);
  });

  it('imports an HTML document as private, and leaves a shared Markdown page shared', async () => {
    const topic = await newTopic();
    const html = await addHtml(topic.id);
    const markdown = await store.createPage(OWNER, { topicId: topic.id, title: 'P', visibility: 'link' });
    const backup = await store.exportData(OWNER);
    backup.pages = backup.pages.map((page) => ({ ...page, visibility: 'link' }));
    storage.clear();
    await store.importBackup(OWNER, backup);
    expect((await store.getPage(OWNER, topic.id, html.id))?.visibility).toBe('private');
    expect((await store.getPage(OWNER, topic.id, markdown.id))?.visibility).toBe('link');
  });

  it('imports nothing when the files or the page data do not fit', async () => {
    const topic = await newTopic();
    await addHtml(topic.id, 'a'.repeat(800_000));
    const backup = await store.exportData(OWNER);
    storage.clear();
    await addHtml((await newTopic()).id, 'b'.repeat(800_000));
    const before = new Map(storage);
    await expect(store.importBackup(OWNER, backup)).rejects.toThrow('about 1.5 MB');
    expect(storage).toEqual(before);

    const small = { ...backup, htmlSources: Object.fromEntries(Object.keys(backup.htmlSources).map((id) => [id, 'small'])) };
    fillStorage(DATA_STORAGE_KEY);
    await expect(store.importBackup(OWNER, small)).rejects.toThrow('is full');
    expect(storage).toEqual(before);
  });

  it('refuses to export when a file can\'t be read', async () => {
    await addHtml((await newTopic()).id);
    storage.set(HTML_STORAGE_KEY, '{not json');
    await expect(store.exportData(OWNER)).rejects.toThrow('could not be read');
  });

  it('remembers the last opened document next to the other device prefs', async () => {
    expect(await store.getLastDocumentId()).toBeNull();
    await store.saveNotesDrawerOpen(true);
    await store.saveLastDocumentId('doc-1');
    expect(await store.getLastDocumentId()).toBe('doc-1');
    expect(await store.getNotesDrawerOpen()).toBe(true);
    storage.set(PREFS_STORAGE_KEY, JSON.stringify({ lastDocumentId: 5 }));
    expect(await store.getLastDocumentId()).toBeNull();
  });
});
