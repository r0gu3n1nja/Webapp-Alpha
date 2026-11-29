import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../types/models';
import { DATA_BACKUP_STORAGE_KEY, DATA_STORAGE_KEY, readEnvelope } from './envelope';
import { SEED_FRIEND_ID, SEED_OWNER_ID } from './seed';
import { LocalStorageStore, StoredDataError } from './store';

const OWNER: User = { id: SEED_OWNER_ID, name: 'Owner', email: 'owner@example.test', role: 'owner' };
const FRIEND: User = { id: SEED_FRIEND_ID, name: 'Friend', email: 'friend@example.test', role: 'friend' };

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
    notes: data.notes.filter((n) => n.visibility === 'private').map((n) => n.title),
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

describe('unreadable stored data', () => {
  for (const [label, raw] of [
    ['invalid JSON', '{not json'],
    ['unknown schema version', JSON.stringify({ schemaVersion: 999 })],
  ]) {
    it(`reports ${label} as StoredDataError and recovers with a backup`, async () => {
      storage.set(DATA_STORAGE_KEY, raw);
      await expect(store.getUsers()).rejects.toBeInstanceOf(StoredDataError);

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
  it('never returns private items to a friend', async () => {
    const secret = privateTitles();
    expect(secret.topics.length + secret.pages.length + secret.notes.length).toBeGreaterThan(0);

    const topics = await store.getTopics(FRIEND);
    const pages = (await Promise.all(topics.map((t) => store.getPagesByTopic(FRIEND, t.id)))).flat();
    for (const name of secret.topics) expect(topics.map((t) => t.name)).not.toContain(name);
    for (const title of secret.pages) expect(pages.map((p) => p.title)).not.toContain(title);
    for (const title of secret.notes) expect((await store.getNotes(FRIEND)).map((n) => n.title)).not.toContain(title);
    for (const title of secret.snippets) expect((await store.getSnippets(FRIEND)).map((s) => s.title)).not.toContain(title);
  });

  it('returns nothing to an anonymous viewer', async () => {
    expect(await store.getTopics(null)).toEqual([]);
    expect(await store.getNotes(null)).toEqual([]);
    expect(await store.getSnippets(null)).toEqual([]);
    expect(await store.search(null, 'a')).toEqual([]);
  });

  it('returns null for a private item fetched directly by a friend', async () => {
    const privateNote = readEnvelope().notes.find((n) => n.visibility === 'private');
    expect(privateNote).toBeDefined();
    expect(await store.getNote(FRIEND, privateNote!.id)).toBeNull();
    expect(await store.getNote(OWNER, privateNote!.id)).not.toBeNull();
  });

  it('keeps private titles out of a friend’s search results', async () => {
    const secret = privateTitles();
    for (const title of [...secret.topics, ...secret.pages, ...secret.notes, ...secret.snippets]) {
      const results = await store.search(FRIEND, title);
      for (const r of results) {
        expect(r.title).not.toBe(title);
        expect(r.subtitle ?? '').not.toContain(title);
      }
    }
  });
});

describe('share tokens are owner-only', () => {
  it('are never included in records returned to a friend', async () => {
    const topics = await store.getTopics(FRIEND);
    const records = [
      ...topics,
      ...(await Promise.all(topics.map((t) => store.getPagesByTopic(FRIEND, t.id)))).flat(),
      ...(await store.getNotes(FRIEND)),
      ...(await store.getSnippets(FRIEND)),
      ...(await store.getWhiteboards(FRIEND)),
      ...(await store.getTopicProgressSummaries(FRIEND)).flatMap((s) => [s.topic, ...(s.currentPage ? [s.currentPage] : [])]),
    ];
    expect(records.some((r) => r.visibility === 'link')).toBe(true);
    for (const r of records) expect(r.shareToken).toBeUndefined();
    const linkTopic = topics.find((t) => t.visibility === 'link')!;
    expect((await store.getTopic(FRIEND, linkTopic.id))?.shareToken).toBeUndefined();
  });

  it('are kept for the owner', async () => {
    const topics = await store.getTopics(OWNER);
    expect(topics.find((t) => t.visibility === 'link')?.shareToken).toBeTruthy();
  });

  it('are not handed out by a share-link lookup (including the parent topic)', async () => {
    const page = await store.createPage(OWNER, {
      topicId: (await store.createTopic(OWNER, { name: 't', description: '', color: '', visibility: 'link' })).id,
      title: 'p',
      visibility: 'link',
    });
    const shared = await store.getByShareToken(page.shareToken!);
    expect(shared?.kind).toBe('page');
    expect(shared?.item.shareToken).toBeUndefined();
    expect(shared?.kind === 'page' ? shared.topic.shareToken : 'n/a').toBeUndefined();
  });
});

describe('friends list', () => {
  it('is returned only to the owner', async () => {
    expect((await store.getFriends(OWNER)).length).toBeGreaterThan(0);
    expect(await store.getFriends(FRIEND)).toEqual([]);
    expect(await store.getFriends(null)).toEqual([]);
  });
});

describe('links to items the viewer cannot access', () => {
  it('show "Unavailable item" in search subtitles, never the hidden title', async () => {
    const hidden = readEnvelope().topics.find((t) => t.visibility === 'private')!;
    await store.createNote(OWNER, { title: 'zeta shared note', topicId: hidden.id, visibility: 'friends' });
    await store.createSnippet(OWNER, { title: 'zeta shared snippet', language: 'bash', topicId: hidden.id, visibility: 'friends' });
    const board = await store.createWhiteboard(OWNER, { title: 'zeta shared board', topicId: hidden.id, visibility: 'friends' });
    expect(board.topicId).toBe(hidden.id);

    const results = await store.search(FRIEND, 'zeta shared');
    expect(results.map((r) => r.type).sort()).toEqual(['note', 'snippet', 'whiteboard']);
    for (const r of results) {
      expect(r.subtitle).toContain('Unavailable item');
      expect(r.subtitle).not.toContain(hidden.name);
    }
    const ownerResults = await store.search(OWNER, 'zeta shared');
    for (const r of ownerResults) expect(r.subtitle).toContain(hidden.name);
  });
});

describe('search on link text', () => {
  it('matches the text a friend would see, not a hidden title behind a link', async () => {
    const data = readEnvelope();
    const hiddenTopic = data.topics.find((t) => t.visibility === 'private')!;
    const openTopic = data.topics.find((t) => t.visibility === 'friends')!;
    await store.createNote(OWNER, {
      title: 'linkcheck note',
      visibility: 'friends',
      contentMd: `See [Xyzzy hidden plan](/topics/${hiddenTopic.id}) and [anything](/topics/${openTopic.id}).`,
    });

    expect(await store.search(FRIEND, 'Xyzzy')).toEqual([]);
    expect((await store.search(OWNER, 'Xyzzy')).length).toBe(0);
    expect((await store.search(OWNER, hiddenTopic.name)).some((r) => r.title === 'linkcheck note')).toBe(true);
    expect((await store.search(FRIEND, hiddenTopic.name)).some((r) => r.title === 'linkcheck note')).toBe(false);
    expect((await store.search(FRIEND, openTopic.name)).some((r) => r.title === 'linkcheck note')).toBe(true);
  });
});

describe('writes', () => {
  it('rejects every write from friends and anonymous viewers', async () => {
    const note = readEnvelope().notes[0];
    for (const viewer of [FRIEND, null]) {
      await expect(store.updateNote(viewer, note.id, { title: 'x' })).rejects.toThrow();
      await expect(store.deleteNote(viewer, note.id)).rejects.toThrow();
      await expect(store.createNote(viewer, { title: 'x' })).rejects.toThrow();
      await expect(store.resetDemoData(viewer)).rejects.toThrow();
    }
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

  it('clears page share tokens when their topic leaves link, so old page links stay dead', async () => {
    const topic = await store.createTopic(OWNER, { name: 't', description: '', color: '', visibility: 'link' });
    const page = await store.createPage(OWNER, { topicId: topic.id, title: 'p', visibility: 'link' });
    const oldToken = page.shareToken!;
    expect(await store.getByShareToken(oldToken)).not.toBeNull();

    await store.updateTopic(OWNER, topic.id, { visibility: 'private' });
    expect((await store.getPage(OWNER, topic.id, page.id))?.shareToken).toBeUndefined();

    await store.updateTopic(OWNER, topic.id, { visibility: 'link' });
    expect(await store.getByShareToken(oldToken)).toBeNull();
    const newToken = (await store.getPage(OWNER, topic.id, page.id))?.shareToken;
    expect(newToken).toBeTruthy();
    expect(newToken).not.toBe(oldToken);
    expect(await store.getByShareToken(newToken!)).not.toBeNull();
  });

  it('does not revive page tokens left over from before revocation existed', async () => {
    const data = readEnvelope();
    const topicById = new Map(data.topics.map((t) => [t.id, t]));
    const stale = data.pages.find((p) => p.shareToken && topicById.get(p.topicId)?.visibility === 'private');
    expect(stale).toBeDefined();
    await store.updateTopic(OWNER, stale!.topicId, { visibility: 'link' });
    expect(await store.getByShareToken(stale!.shareToken!)).toBeNull();
  });

  it('leaves page tokens alone when a link topic is edited without leaving link', async () => {
    const topic = await store.createTopic(OWNER, { name: 't', description: '', color: '', visibility: 'link' });
    const page = await store.createPage(OWNER, { topicId: topic.id, title: 'p', visibility: 'link' });
    await store.updateTopic(OWNER, topic.id, { name: 'renamed' });
    expect(await store.getByShareToken(page.shareToken!)).not.toBeNull();
  });

  it('issues a share token on entering link and clears it on leaving', async () => {
    const note = await store.createNote(OWNER, { title: 'n' });
    expect(note.shareToken).toBeUndefined();
    const linked = await store.updateNote(OWNER, note.id, { visibility: 'link' });
    expect(linked.shareToken).toBeTruthy();
    expect((await store.updateNote(OWNER, note.id, { title: 'n2' })).shareToken).toBe(linked.shareToken);
    expect((await store.updateNote(OWNER, note.id, { visibility: 'friends' })).shareToken).toBeUndefined();

    const snippet = await store.createSnippet(OWNER, { title: 's', visibility: 'link' });
    expect(snippet.shareToken).toBeTruthy();
    expect((await store.updateSnippet(OWNER, snippet.id, { visibility: 'private' })).shareToken).toBeUndefined();

    const topic = await store.createTopic(OWNER, { name: 't', description: '', color: '', visibility: 'link' });
    expect(topic.shareToken).toBeTruthy();
    expect((await store.updateTopic(OWNER, topic.id, { visibility: 'friends' })).shareToken).toBeUndefined();
  });

  it('defaults "Save as snippet"-style creates to private', async () => {
    expect((await store.createSnippet(OWNER, { title: 's' })).visibility).toBe('private');
  });

  it('refuses progress on a page the friend cannot view', async () => {
    const data = readEnvelope();
    const privateTopic = data.topics.find((t) => t.visibility === 'private')!;
    const hiddenPage = data.pages.find((p) => p.topicId === privateTopic.id)!;
    await expect(store.togglePageProgress(FRIEND, hiddenPage.topicId, hiddenPage.id)).rejects.toThrow();
  });
});

describe('share token lookup', () => {
  it('does not open a link page inside a private topic', async () => {
    const data = readEnvelope();
    const topicById = new Map(data.topics.map((t) => [t.id, t]));
    const blocked = data.pages.find((p) => p.shareToken && topicById.get(p.topicId)?.visibility !== 'link');
    expect(blocked).toBeDefined();
    expect(await store.getByShareToken(blocked!.shareToken!)).toBeNull();
  });

  it('returns nothing for an unknown or empty token', async () => {
    expect(await store.getByShareToken('nope')).toBeNull();
    expect(await store.getByShareToken('  ')).toBeNull();
  });
});

describe('whiteboards', () => {
  it('rejects board updates and deletes from friends, anonymous viewers and non-owning owners', async () => {
    const board = await store.createWhiteboard(OWNER, { title: 'b' });
    const data = readEnvelope();
    for (const viewer of [FRIEND, null, { ...OWNER, id: 'another-owner' }]) {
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
    expect(await store.getByShareToken(linked.shareToken!)).not.toBeNull();
    expect((await store.getWhiteboard(FRIEND, board.id))?.shareToken).toBeUndefined();
    expect((await store.updateWhiteboard(OWNER, board.id, { title: 'b2' })).shareToken).toBe(linked.shareToken);

    expect((await store.updateWhiteboard(OWNER, board.id, { visibility: 'friends' })).shareToken).toBeUndefined();
    expect(await store.getByShareToken(linked.shareToken!)).toBeNull();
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
    expect(await store.getByShareToken(board.shareToken!)).toBeNull();
  });
});
