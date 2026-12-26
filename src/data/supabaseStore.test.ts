// Contract tests: SupabaseStore against the LOCAL Supabase stack (CI job `supabase`, after
// supabase/api-check/fixture.sql is loaded). Skipped unless SUPABASE_URL is set:
//   SUPABASE_URL=<local API_URL> SUPABASE_ANON_KEY=<local ANON_KEY> npx vitest run src/data/supabaseStore.test.ts
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NotOwnerError } from '../auth/permissions';
import { createEmbeddedItem } from '../features/editor/createItem';
import type { User } from '../types/models';
import { sanitizeSharedMarkdown } from '../utils/internalLinks';
import { toExportJson } from './exportData';
import { MEDIA_NAME, MediaError } from './media';
import { parseBackup } from './ownerImport';
import { createSeedData } from './seed';
import { createParityItems, parityCases, parityOutcome } from './searchParity.fixture';
import { hiddenIds, sanitizeCorpus, sanitizeExpected, type SanitizeIds } from './shareSanitize.fixture';
import { SupabaseStore } from './supabaseStore';

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
// The fixture's password users exist only locally; refuse any other host.
const isLocal = !!url && ['127.0.0.1', 'localhost'].includes(new URL(url).hostname);

const OWNER_ID = '11111111-1111-1111-1111-111111111111';
const run = `t${Date.now()}`; // unique names: the fixture database is shared with api-check

/** Test-only: signs the store's own client in with a fixture password user. */
async function signInWithPassword(store: SupabaseStore, email: string, password: string) {
  const db = await (store as unknown as { db(): Promise<SupabaseClient> }).db();
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

describe.skipIf(!isLocal)('SupabaseStore (local stack)', () => {
  let store: SupabaseStore;
  let owner: User;

  beforeAll(async () => {
    vi.stubEnv('VITE_SUPABASE_URL', url!);
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', anonKey!);
    store = new SupabaseStore('supabase');
    expect(await store.getCurrentUser()).toBeNull();
    await signInWithPassword(store, 'owner@test.local', 'local-only-owner-password');
    owner = (await store.getCurrentUser())!;
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('signs in the Owner from app_owner', () => {
    expect(owner).toEqual({ id: OWNER_ID, name: 'owner', email: 'owner@test.local' });
  });

  it('treats a malformed id as not found', async () => {
    expect(await store.getTopic(owner, 'not-a-uuid')).toBeNull();
    expect(await store.getPagesByTopic(owner, 'not-a-uuid')).toEqual([]);
    expect(await store.getNote(owner, 'nope')).toBeNull();
  });

  it('manages topic share tokens on the server: issue, clear, reissue', async () => {
    const topic = await store.createTopic(owner, { name: ` ${run} topic `, description: '', color: '#14B8A6', visibility: 'link' });
    expect(topic.name).toBe(`${run} topic`);
    expect(topic.ownerId).toBe(OWNER_ID);
    expect(topic.shareToken).toMatch(/^[0-9a-f-]{36}$/);
    expect((await store.getShared(topic.shareToken!))?.kind ?? null).toBe('topic');

    const hidden = await store.updateTopic(owner, topic.id, { visibility: 'private' });
    expect(hidden.shareToken).toBeUndefined();
    expect((await store.getShared(topic.shareToken!))?.kind ?? null).toBeNull();

    const relinked = await store.updateTopic(owner, topic.id, { visibility: 'link', name: 'renamed' });
    expect(relinked.shareToken).toBeTruthy();
    expect(relinked.shareToken).not.toBe(topic.shareToken);
    expect(relinked.name).toBe('renamed');
    expect(Date.parse(relinked.updatedAt)).toBeGreaterThanOrEqual(Date.parse(topic.updatedAt));
  });

  it('creates private pages, reorders, imports and cascades a topic delete', async () => {
    const topic = await store.createTopic(owner, { name: `${run} pages`, description: '', color: '#14B8A6', visibility: 'link' });
    const a = await store.createPage(owner, { topicId: topic.id, title: 'A' });
    const b = await store.createPage(owner, { topicId: topic.id, title: ' ' });
    expect([a.visibility, b.visibility]).toEqual(['private', 'private']);
    expect(b.title).toBe('Untitled page');
    expect(b.order).toBe(a.order + 1);

    await store.updatePage(owner, topic.id, a.id, { visibility: 'link', contentMd: '# A' });
    await store.reorderPages(owner, topic.id, [b.id, a.id]);
    expect((await store.getPagesByTopic(owner, topic.id)).map((p) => p.id)).toEqual([b.id, a.id]);
    expect((await store.getPage(owner, topic.id, a.id))?.contentMd).toBe('# A');

    const imported = await store.importMarkdownToTopic(owner, topic.id, {
      mode: 'replace',
      updateDescription: true,
      description: 'from import',
      pages: [{ title: 'I1', contentMd: 'one' }, { title: 'I2', contentMd: 'two' }],
    });
    expect(imported.map((p) => [p.title, p.visibility])).toEqual([['I1', 'private'], ['I2', 'private']]);
    expect((await store.getPagesByTopic(owner, topic.id)).map((p) => p.title)).toEqual(['I1', 'I2']);
    expect((await store.getTopic(owner, topic.id))?.description).toBe('from import');

    await store.togglePageProgress(owner, topic.id, imported[0].id);
    await store.deleteTopic(owner, topic.id);
    expect(await store.getTopic(owner, topic.id)).toBeNull();
    expect(await store.getPagesByTopic(owner, topic.id)).toEqual([]);
    expect((await store.getProgress(owner)).some((p) => p.pageId === imported[0].id)).toBe(false);
  });

  it('keeps notes unshared, normalises tags, round-trips the anchor and drops a page that leaves the topic', async () => {
    const t1 = await store.createTopic(owner, { name: `${run} n1`, description: '', color: '#14B8A6', visibility: 'private' });
    const t2 = await store.createTopic(owner, { name: `${run} n2`, description: '', color: '#14B8A6', visibility: 'private' });
    const page = await store.createPage(owner, { topicId: t1.id, title: 'P' });
    const note = await store.createNote(owner, { title: `${run} note`, tags: [' #Ops ', 'ops'], topicId: t1.id, pageId: page.id });
    expect(note.tags).toEqual(['ops']);
    expect('visibility' in note || 'shareToken' in note).toBe(false);
    expect((await store.getNotesByPage(owner, page.id)).map((n) => n.id)).toEqual([note.id]);

    const anchor = { quote: 'quoted', prefix: 'before ', suffix: ' after' };
    const anchored = await store.updateNote(owner, note.id, { anchor });
    expect(anchored.anchor).toEqual(anchor);
    expect((await store.getNote(owner, note.id))?.anchor).toEqual(anchor);
    expect(note.anchor).toBeUndefined();

    const moved = await store.updateNote(owner, note.id, { topicId: t2.id });
    expect(moved.topicId).toBe(t2.id);
    expect(moved.pageId).toBeUndefined();
    expect(moved.anchor).toBeUndefined(); // an anchor means nothing without its page

    await store.deleteNote(owner, note.id);
    expect(await store.getNote(owner, note.id)).toBeNull();
  });

  it('round-trips snippets and boards; lists skip the scene', async () => {
    const snippet = await store.createSnippet(owner, { title: `${run} snippet`, language: 'Bash' });
    expect(snippet.visibility).toBe('private');
    const linked = await store.updateSnippet(owner, snippet.id, { visibility: 'link' });
    expect((await store.getShared(linked.shareToken!))?.kind ?? null).toBe('snippet');

    const scene = { elements: [{ id: 'r1', type: 'rectangle', text: 'Ünïcode 学习' }], appState: { viewBackgroundColor: '#123456' } };
    const board = await store.createWhiteboard(owner, { title: `${run} board` });
    await store.updateWhiteboard(owner, board.id, { scene, visibility: 'link' });
    const loaded = await store.getWhiteboard(owner, board.id);
    expect(loaded?.scene).toEqual(scene);
    expect((await store.getShared(loaded!.shareToken!))?.kind ?? null).toBe('whiteboard');
    expect((await store.getWhiteboards(owner)).find((b) => b.id === board.id)?.scene).toBeNull();

    expect((await store.search(owner, `${run} snippet`)).map((r) => r.id)).toEqual([snippet.id]);
    await store.deleteSnippet(owner, snippet.id);
    await store.deleteWhiteboard(owner, board.id);
    expect(await store.getWhiteboard(owner, board.id)).toBeNull();
  });

  it('searches with search_workspace exactly like the local twin (parity cases)', async () => {
    const ids = await createParityItems(store, owner, run);
    for (const c of parityCases(ids)) {
      expect(parityOutcome(await store.search(owner, c.q), ids), c.q).toEqual({ full: [...c.full].sort(), partial: [...c.partial].sort() });
    }
    const [hit] = (await store.search(owner, 'sourcet')).filter((r) => r.id === ids.basics);
    expect(hit).toMatchObject({ type: 'page', title: 'Search basics', subtitle: `${run} Parity`, href: `/topics/${ids.topic}/${ids.basics}`, visibility: 'private' });
    expect(hit.excerpt).toContain('\u0002sourcetype\u0003');
    await store.deleteSnippet(owner, ids.snippet);
    await store.deleteWhiteboard(owner, ids.board);
    await store.deleteNote(owner, ids.note);
    await store.deleteTopic(owner, ids.topic);
  });

  it('exports everything, board scenes included', async () => {
    const board = await store.createWhiteboard(owner, { title: `${run} export board` });
    await store.updateWhiteboard(owner, board.id, { scene: { elements: [{ id: 'x', type: 'text', text: 'kept' }] } });
    const data = await store.exportData(owner);
    expect(data.whiteboards.find((b) => b.id === board.id)?.scene).toEqual({ elements: [{ id: 'x', type: 'text', text: 'kept' }] });
    await store.deleteWhiteboard(owner, board.id);
  });

  it('reports the database size to the Owner only', async () => {
    expect(await store.getDatabaseSize(owner)).toBeGreaterThan(0);
  });

  it('creates private, topic-linked items for editor embeds (createEmbeddedItem)', async () => {
    const topic = await store.createTopic(owner, { name: `${run} embeds`, description: '', color: '#14B8A6', visibility: 'link' });
    const snippetBlock = await createEmbeddedItem(store, owner, { kind: 'snippet', title: `${run} new snippet`, language: 'yml', code: 'a: 1' }, topic.id);
    const boardBlock = await createEmbeddedItem(store, owner, { kind: 'whiteboard', title: `${run} new board` }, topic.id);
    expect([snippetBlock.mode, boardBlock.mode]).toEqual(['embed', 'embed']);
    expect(await store.getSnippet(owner, snippetBlock.id)).toMatchObject({ language: 'yaml', code: 'a: 1', topicId: topic.id, visibility: 'private' });
    const board = await store.getWhiteboard(owner, boardBlock.id);
    expect(board).toMatchObject({ topicId: topic.id, visibility: 'private' });
    expect(board?.shareToken).toBeUndefined();
    // Not in the shared topic's bundle until the Owner publishes them.
    const shared = JSON.stringify(await store.getShared(topic.shareToken!));
    expect(shared).not.toContain(`${run} new`);
    await store.deleteSnippet(owner, snippetBlock.id);
    await store.deleteWhiteboard(owner, boardBlock.id);
    await store.deleteTopic(owner, topic.id);
  });

  it('toggles Owner progress and reports it in topic summaries', async () => {
    const topic = await store.createTopic(owner, { name: `${run} progress`, description: '', color: '#14B8A6', visibility: 'private' });
    const page = await store.createPage(owner, { topicId: topic.id, title: 'P' });
    expect(await store.togglePageProgress(owner, topic.id, page.id)).toBe(true);
    const summary = (await store.getTopicProgressSummaries(owner)).find((s) => s.topic.id === topic.id);
    expect(summary).toMatchObject({ totalPages: 1, completedPages: 1 });
    expect(await store.togglePageProgress(owner, topic.id, page.id)).toBe(false);
    await store.deleteTopic(owner, topic.id);
  });

  it('imports a local backup once, keeping ids and history; a re-run adds nothing', async () => {
    const data = parseBackup(JSON.stringify(createSeedData()));
    const first = await store.importBackup(owner, data);
    expect(first.topics).toEqual({ sent: data.topics.length, added: data.topics.length });
    expect(first.whiteboards.added).toBe(data.whiteboards.length);
    expect(first.progress.added).toBe(data.progress.length);

    const page = data.pages[0];
    const stored = await store.getPage(owner, page.topicId, page.id);
    expect(stored).toMatchObject({ id: page.id, title: page.title, createdAt: expect.any(String), ownerId: OWNER_ID });
    expect(Date.parse(stored!.createdAt)).toBe(Date.parse(page.createdAt));
    const linkTopic = data.topics.find((t) => t.visibility === 'link')!;
    const imported = await store.getTopic(owner, linkTopic.id);
    expect(imported?.shareToken).toBeTruthy();
    expect(imported?.shareToken).not.toBe(linkTopic.shareToken); // the server issues its own

    const again = await store.importBackup(owner, data);
    for (const table of ['topics', 'pages', 'notes', 'snippets', 'whiteboards', 'progress'] as const) {
      expect(again[table].added).toBe(0);
    }
    for (const topic of data.topics) await store.deleteTopic(owner, topic.id);
    for (const note of data.notes) await store.deleteNote(owner, note.id);
    for (const snippet of data.snippets) await store.deleteSnippet(owner, snippet.id);
    for (const board of data.whiteboards) await store.deleteWhiteboard(owner, board.id);
  });

  it('gives a signed-in stranger No access and nothing else', async () => {
    const strangerStore = new SupabaseStore('supabase');
    await signInWithPassword(strangerStore, 'stranger@test.local', 'local-only-stranger-password');
    await expect(strangerStore.getCurrentUser()).rejects.toBeInstanceOf(NotOwnerError);

    // Even if a stranger's viewer object reached the store, RLS returns and changes nothing.
    const stranger: User = { id: '22222222-2222-2222-2222-222222222222', name: 's', email: 's@test.local' };
    expect(await strangerStore.getTopics(stranger)).toEqual([]);
    expect(await strangerStore.getNotes(stranger)).toEqual([]);
    expect(await strangerStore.search(stranger, run)).toEqual([]);
    expect(await strangerStore.getDatabaseSize(stranger)).toBeNull();
    await expect(strangerStore.createTopic(stranger, { name: 'x', description: '', color: '#000000', visibility: 'private' })).rejects.toThrow();
    const ownerTopic = (await store.getTopics(owner))[0];
    await expect(strangerStore.updateTopic(stranger, ownerTopic.id, { name: 'hijack' })).rejects.toThrow('Topic not found.');
    expect((await store.getTopic(owner, ownerTopic.id))?.name).toBe(ownerTopic.name);
    await strangerStore.signOut();
  });

  it('serves get_shared and get_shared_board to an anonymous visitor: link items only, display fields only', async () => {
    const topic = await store.createTopic(owner, { name: `${run} LINK-topic`, description: 'd', color: '#14B8A6', visibility: 'link' });
    const page = await store.createPage(owner, { topicId: topic.id, title: 'LINK-page', contentMd: 'body', visibility: 'link' });
    const hiddenPage = await store.createPage(owner, { topicId: topic.id, title: 'PRIVATE-page', contentMd: 'PRIVATE-body' });
    const snippets = [
      await store.createSnippet(owner, { title: 'LINK-snippet', topicId: topic.id, visibility: 'link' }),
      await store.createSnippet(owner, { title: 'PRIVATE-snippet', code: 'PRIVATE-code', topicId: topic.id }),
    ];
    const note = await store.createNote(owner, { title: 'PRIVATE-note', contentMd: 'PRIVATE-note-body', topicId: topic.id, pageId: page.id });
    const scene = { elements: [{ id: 'e1', type: 'text', text: 'LINK-scene' }] };
    const board = await store.createWhiteboard(owner, { title: 'LINK-board', topicId: topic.id, pageId: hiddenPage.id, visibility: 'link' });
    await store.updateWhiteboard(owner, board.id, { scene });
    const hiddenBoard = await store.createWhiteboard(owner, { title: 'PRIVATE-board', topicId: topic.id });

    const anon = new SupabaseStore('supabase');
    const view = await anon.getShared(topic.shareToken!);
    expect(view?.kind).toBe('topic');
    if (view?.kind !== 'topic') return;
    expect(Object.keys(view).sort()).toEqual(['boards', 'kind', 'pages', 'snippets', 'topic']);
    expect(Object.keys(view.topic).sort()).toEqual(['color', 'description', 'icon', 'name', 'updatedAt']);
    expect(view.pages.map((p) => [p.id, p.title, p.contentMd])).toEqual([[page.id, 'LINK-page', 'body']]);
    expect(Object.keys(view.pages[0]).sort()).toEqual(['contentMd', 'id', 'order', 'title', 'updatedAt']);
    expect(view.snippets.map((s) => s.title)).toEqual(['LINK-snippet']);
    expect(Object.keys(view.snippets[0]).sort()).toEqual(['code', 'description', 'id', 'language', 'tags', 'title', 'updatedAt']);
    expect(view.boards.map((b) => [b.id, b.title, b.pageId])).toEqual([[board.id, 'LINK-board', null]]);
    expect(JSON.stringify(view)).not.toContain('PRIVATE-');

    expect(await anon.getSharedBoard(topic.shareToken!, board.id)).toEqual({ title: 'LINK-board', scene, updatedAt: expect.any(String) });
    expect(await anon.getSharedBoard(topic.shareToken!, hiddenBoard.id)).toBeNull();
    expect(await anon.getSharedBoard(topic.shareToken!, 'not-a-uuid')).toBeNull();
    expect(await anon.getSharedBoard('junk', board.id)).toBeNull();
    expect(await anon.getSharedBoard(board.shareToken!, board.id)).toBeNull(); // a board token is not a topic token
    expect(await anon.getShared('junk')).toBeNull();

    // Leaving link kills the token; coming back issues a new one.
    const relinked = await store.updateTopic(owner, topic.id, { visibility: 'private' }).then(() =>
      store.updateTopic(owner, topic.id, { visibility: 'link' }),
    );
    expect(await anon.getShared(topic.shareToken!)).toBeNull();
    expect(await anon.getSharedBoard(topic.shareToken!, board.id)).toBeNull();
    expect((await anon.getShared(relinked.shareToken!))?.kind).toBe('topic');
    for (const s of snippets) await store.deleteSnippet(owner, s.id);
    await store.deleteNote(owner, note.id);
    await store.deleteWhiteboard(owner, board.id);
    await store.deleteWhiteboard(owner, hiddenBoard.id);
    await store.deleteTopic(owner, topic.id);
  });

  it('get_shared rewrites internal links exactly like sanitizeSharedMarkdown (S1, SQL/TS parity)', async () => {
    const topic = await store.createTopic(owner, { name: `${run} S1`, description: '', color: '#14B8A6', visibility: 'link' });
    const otherTopic = await store.createTopic(owner, { name: `${run} S1 other`, description: '', color: '#14B8A6', visibility: 'link' });
    const keptPage = await store.createPage(owner, { topicId: topic.id, title: 'Kept', visibility: 'link' });
    const privPage = await store.createPage(owner, { topicId: topic.id, title: 'PRIVATE-page' });
    const otherPage = await store.createPage(owner, { topicId: otherTopic.id, title: 'Other', visibility: 'link' });
    const note = await store.createNote(owner, { title: 'PRIVATE-note' });
    const snippets = [
      await store.createSnippet(owner, { title: 'Kept', topicId: topic.id, visibility: 'link' }),
      await store.createSnippet(owner, { title: 'PRIVATE-snippet', topicId: topic.id }),
      await store.createSnippet(owner, { title: 'Other', topicId: otherTopic.id, visibility: 'link' }),
    ];
    const boards = [
      await store.createWhiteboard(owner, { title: 'Kept', topicId: topic.id, visibility: 'link' }),
      await store.createWhiteboard(owner, { title: 'PRIVATE-board', topicId: topic.id }),
    ];
    const ids: SanitizeIds = {
      topic: topic.id, keptPage: keptPage.id, privPage: privPage.id, note: note.id,
      keptSnippet: snippets[0].id, privSnippet: snippets[1].id, keptBoard: boards[0].id, privBoard: boards[1].id,
      otherTopic: otherTopic.id, otherPage: otherPage.id, otherSnippet: snippets[2].id,
    };
    const corpus = sanitizeCorpus(ids);
    await store.updatePage(owner, topic.id, keptPage.id, { contentMd: corpus });
    const sharedSnippet = await store.updateSnippet(owner, snippets[0].id, { description: corpus });

    const anon = new SupabaseStore('supabase');
    const view = await anon.getShared(topic.shareToken!);
    if (view?.kind !== 'topic') throw new Error('expected a topic view');
    const keep = { pages: new Set([keptPage.id]), snippets: new Set([snippets[0].id]), boards: new Set([boards[0].id]) };
    expect(view.pages[0].contentMd).toBe(sanitizeSharedMarkdown(corpus, keep));
    expect(view.pages[0].contentMd).toBe(sanitizeExpected(ids));
    expect(view.snippets[0].description).toBe(sanitizeExpected(ids));
    const json = JSON.stringify(view);
    expect(json).not.toContain('PRIVATE-');
    for (const id of hiddenIds(ids)) expect(json).not.toContain(id);

    const single = await anon.getShared(sharedSnippet.shareToken!);
    if (single?.kind !== 'snippet') throw new Error('expected a snippet view');
    expect(single.snippet.description).toBe(sanitizeSharedMarkdown(corpus, { pages: new Set(), snippets: new Set(), boards: new Set() }));

    for (const s of snippets) await store.deleteSnippet(owner, s.id);
    for (const b of boards) await store.deleteWhiteboard(owner, b.id);
    await store.deleteNote(owner, note.id);
    await store.deleteTopic(owner, topic.id);
    await store.deleteTopic(owner, otherTopic.id);
  });

  it('stores images privately: the Owner signs them, anon only while something shared references them', async () => {
    const image = (bytes: number, type = 'image/webp') => ({ blob: new Blob([new Uint8Array(bytes)], { type }), ext: 'webp' as const });
    const name = await store.uploadMedia(owner, image(1000));
    expect(name).toMatch(MEDIA_NAME);
    expect((await store.listMedia(owner)).find((f) => f.name === name)).toMatchObject({ size: 1000 });
    const ownerUrl = (await store.getMediaUrls(owner, [name]))[name];
    expect(ownerUrl).toContain('/storage/v1/object/sign/media/');
    expect((await fetch(ownerUrl)).status).toBe(200);
    expect((await fetch(`${url}/storage/v1/object/public/media/${name}`)).ok).toBe(false); // no public URLs
    expect((await store.downloadMedia(owner, name)).size).toBe(1000); // images export
    // Import images: an exported file goes back under its own name; an existing name is skipped, never overwritten.
    const webp = new Uint8Array(40);
    webp.set([82, 73, 70, 70], 0); // RIFF
    webp.set([87, 69, 66, 80], 8); // WEBP
    const restored = `${crypto.randomUUID()}.webp`;
    expect(await store.importMedia(owner, restored, new Blob([webp]))).toBe(true);
    expect(await store.importMedia(owner, restored, new Blob([webp]))).toBe(false);
    expect(await store.importMedia(owner, name, new Blob([webp]))).toBe(false);
    expect((await store.downloadMedia(owner, name)).size).toBe(1000);
    await expect(store.importMedia(owner, `${crypto.randomUUID()}.webp`, new Blob(['<svg/>']))).rejects.toThrow('not a WebP');
    await store.deleteMedia(owner, [restored]);
    await expect(store.downloadMedia(owner, `${crypto.randomUUID()}.webp`)).rejects.toBeInstanceOf(MediaError);

    // Bucket and policy limits, through the Owner's own client.
    await expect(store.uploadMedia(owner, image(1000, 'image/png'))).rejects.toBeInstanceOf(MediaError);
    await expect(store.uploadMedia(owner, image(2 * 1024 * 1024 + 1))).rejects.toThrow('2 MB');
    const db = await (store as unknown as { db(): Promise<SupabaseClient> }).db();
    const bucket = db.storage.from('media');
    expect((await bucket.upload(`${crypto.randomUUID()}.webp`, image(2 * 1024 * 1024 + 1).blob, { contentType: 'image/webp' })).error).toBeTruthy();
    expect((await bucket.upload(name, image(10).blob, { contentType: 'image/webp', upsert: true })).error).toBeTruthy(); // no overwrite
    expect((await bucket.upload(`x/${crypto.randomUUID()}.webp`, image(10).blob, { contentType: 'image/webp' })).error).toBeTruthy();

    const topic = await store.createTopic(owner, { name: `${run} media`, description: '', color: '#14B8A6', visibility: 'link' });
    const page = await store.createPage(owner, { topicId: topic.id, title: 'LINK-media', contentMd: `![a](media:${name})`, visibility: 'link' });
    const anonUrls = await new SupabaseStore('supabase').getSharedMediaUrls([name]);
    expect(Object.keys(anonUrls)).toEqual([name]);
    expect((await fetch(anonUrls[name])).status).toBe(200);
    const view = JSON.stringify(await new SupabaseStore('supabase').getShared(topic.shareToken!));
    expect(view).toContain(`media:${name}`);
    expect(view).not.toContain(OWNER_ID); // no owner id in paths

    await store.updatePage(owner, topic.id, page.id, { visibility: 'private' });
    expect(await new SupabaseStore('supabase').getSharedMediaUrls([name])).toEqual({});
    const note = await store.createNote(owner, { title: 'PRIVATE-note', contentMd: `![a](media:${name})` });
    expect(await new SupabaseStore('supabase').getSharedMediaUrls([name])).toEqual({}); // notes never share

    const strangerStore = new SupabaseStore('supabase');
    await signInWithPassword(strangerStore, 'stranger@test.local', 'local-only-stranger-password');
    const stranger: User = { id: '22222222-2222-2222-2222-222222222222', name: 's', email: 's@test.local' };
    await expect(strangerStore.uploadMedia(stranger, image(10))).rejects.toThrow();
    await expect(strangerStore.importMedia(stranger, `${crypto.randomUUID()}.webp`, new Blob([webp]))).rejects.toThrow();
    expect(await strangerStore.getMediaUrls(stranger, [name])).toEqual({});
    expect(await strangerStore.listMedia(stranger)).toEqual([]);
    await strangerStore.deleteMedia(stranger, [name]);
    expect((await store.listMedia(owner)).some((f) => f.name === name)).toBe(true);
    await strangerStore.signOut();

    await store.deleteMedia(owner, [name]);
    expect((await store.listMedia(owner)).some((f) => f.name === name)).toBe(false);
    expect((await fetch(ownerUrl)).ok).toBe(false); // the file is gone, not just its row
    await store.deleteNote(owner, note.id);
    await store.deleteTopic(owner, topic.id);
  });

  it('lets an anonymous visitor resolve share tokens but read no tables', async () => {
    const topic = await store.createTopic(owner, { name: `${run} anon`, description: '', color: '#14B8A6', visibility: 'link' });
    const anon = new SupabaseStore('supabase');
    expect(await anon.getCurrentUser()).toBeNull();
    expect((await anon.getShared(topic.shareToken!))?.kind ?? null).toBe('topic');
    expect((await anon.getShared('00000000-0000-0000-0000-000000000000'))?.kind ?? null).toBeNull();
    expect(await anon.getTopics(null)).toEqual([]);
    expect(await anon.search(null, run)).toEqual([]);
    const anonDb = await (anon as unknown as { db(): Promise<SupabaseClient> }).db();
    expect((await anonDb.rpc('search_workspace', { q: run })).error?.code).toBe('42501');
    expect((await anonDb.rpc('database_size')).error?.code).toBe('42501');
    await store.deleteTopic(owner, topic.id);
  });

  it('saves, replaces, reads, finds and deletes an HTML document; stranger and anon get nothing', async () => {
    const topic = await store.createTopic(owner, { name: `${run} html`, description: '', color: '#14B8A6', visibility: 'link' });
    const first = await store.createPage(owner, { topicId: topic.id, title: 'First', cover: 'map-3' });
    expect(first).toMatchObject({ format: 'markdown', cover: 'map-3' });
    const source = '\uFEFF<!doctype html>\r\n<p>\u{1F600} caf\u00e9 "quoted" \\u0041</p>\n';
    const page = await store.createHtmlPage(owner, { topicId: topic.id, title: ' Doc ', searchText: `${run}htmlword`, source, cover: 'flow-1' });
    expect(page).toMatchObject({ title: 'Doc', format: 'html', cover: 'flow-1', visibility: 'private', order: first.order + 1, contentMd: `${run}htmlword`, ownerId: OWNER_ID });
    expect(await store.getHtmlSource(owner, topic.id, page.id)).toBe(source);
    expect(await store.getHtmlSource(owner, topic.id, first.id)).toBeNull();
    expect((await store.search(owner, `${run}htmlword`)).map((r) => r.id)).toEqual([page.id]);

    const replaced = await store.replaceHtmlFile(owner, topic.id, page.id, { searchText: `${run}newword`, source: '<p>new</p>' });
    expect(replaced).toMatchObject({ id: page.id, title: 'Doc', cover: 'flow-1', topicId: topic.id, order: page.order, contentMd: `${run}newword`, createdAt: page.createdAt });
    expect(await store.getHtmlSource(owner, topic.id, page.id)).toBe('<p>new</p>');
    expect(await store.search(owner, `${run}htmlword`)).toEqual([]);
    await expect(store.replaceHtmlFile(owner, topic.id, first.id, { searchText: '', source: 'x' })).rejects.toThrow('HTML document not found');
    await expect(store.updatePage(owner, topic.id, page.id, { contentMd: 'x' })).rejects.toThrow('HTML document');
    await expect(store.togglePageProgress(owner, topic.id, page.id)).rejects.toThrow();
    expect((await store.updatePage(owner, topic.id, page.id, { title: 'Renamed' })).format).toBe('html');

    // Set to link in a link topic it still stays out of the share payload.
    await store.updatePage(owner, topic.id, page.id, { visibility: 'link' });
    const anon = new SupabaseStore('supabase');
    const view = await anon.getShared(topic.shareToken!);
    expect(view?.kind).toBe('topic');
    expect(JSON.stringify(view)).not.toContain(page.id);

    // The Owner's viewer object on another session: row-level security is what refuses.
    const strangerStore = new SupabaseStore('supabase');
    await signInWithPassword(strangerStore, 'stranger@test.local', 'local-only-stranger-password');
    for (const other of [strangerStore, anon]) {
      const db = await (other as unknown as { db(): Promise<SupabaseClient> }).db();
      const rows = await db.from('page_html').select('page_id');
      expect(rows.data ?? []).toEqual([]);
      for (const p_replace of [true, false]) {
        const p_page = { id: p_replace ? page.id : crypto.randomUUID(), topic_id: topic.id, title: 'hijack', content_md: 'hijack' };
        expect((await db.rpc('save_html_page', { p_page, p_source: 'hijack', p_replace })).error).toBeTruthy();
      }
    }
    expect(await strangerStore.getLibrary(owner)).toEqual([]);
    expect(await strangerStore.getHtmlSource(owner, topic.id, page.id)).toBeNull();
    await expect(strangerStore.createHtmlPage(owner, { topicId: topic.id, title: 'x', searchText: '', source: 'x', cover: 'flow-1' })).rejects.toThrow();
    await expect(strangerStore.replaceHtmlFile(owner, topic.id, page.id, { searchText: '', source: 'hijack' })).rejects.toThrow('HTML document not found');
    expect(await anon.getLibrary(null)).toEqual([]);
    expect(await anon.getHtmlSource(null, topic.id, page.id)).toBeNull();
    await strangerStore.signOut();
    expect(await store.getHtmlSource(owner, topic.id, page.id)).toBe('<p>new</p>');

    // A Markdown import that replaces the pages keeps the document, before the imported ones.
    await store.importMarkdownToTopic(owner, topic.id, { mode: 'replace', updateDescription: false, pages: [{ title: 'I1', contentMd: 'one' }] });
    expect((await store.getPagesByTopic(owner, topic.id)).map((p) => p.title)).toEqual(['Renamed', 'I1']);
    expect(await store.getHtmlSource(owner, topic.id, page.id)).toBe('<p>new</p>');

    await store.deletePage(owner, topic.id, page.id);
    expect(await store.getPage(owner, topic.id, page.id)).toBeNull();
    const ownerDb = await (store as unknown as { db(): Promise<SupabaseClient> }).db();
    expect((await ownerDb.from('page_html').select('page_id').eq('page_id', page.id)).data).toEqual([]);
    await store.deleteTopic(owner, topic.id);
  }, 30_000);

  it('downloads no document contents for the library', async () => {
    const marker = `${run}contents`;
    const topic = await store.createTopic(owner, { name: `${run} library`, description: '', color: '#14B8A6', visibility: 'private' });
    const markdown = await store.createPage(owner, { topicId: topic.id, title: 'Markdown', contentMd: `${marker} body` });
    const html = await store.createHtmlPage(owner, { topicId: topic.id, title: 'Html', searchText: `${marker} text`, source: `<p>${marker}</p>`, cover: 'grid-2' });

    const bodies: string[] = [];
    const realFetch = globalThis.fetch;
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (...args) => {
      const response = await realFetch(...args);
      bodies.push(await response.clone().text());
      return response;
    });
    let library;
    try {
      library = await store.getLibrary(owner);
      expect(bodies.join('\n')).toContain(html.id); // the responses were seen
      expect(bodies.join('\n')).not.toContain(marker);
      bodies.length = 0;
      await store.getPage(owner, topic.id, markdown.id);
      expect(bodies.join('\n')).toContain(marker); // and the marker would have been
    } finally {
      spy.mockRestore();
    }
    const mine = library.filter((document) => document.topicId === topic.id);
    expect(mine.map((document) => document.id)).toEqual([html.id, markdown.id]); // newest first
    expect(mine[0]).toMatchObject({ title: 'Html', format: 'html', cover: 'grid-2' });
    expect(library.some((document) => 'contentMd' in document)).toBe(false);
    await store.deleteTopic(owner, topic.id);
  });

  it('exports and imports HTML documents; an existing id is skipped, file included', async () => {
    const topic = await store.createTopic(owner, { name: `${run} html backup`, description: '', color: '#14B8A6', visibility: 'private' });
    const source = '\uFEFF<p>\u{1F600}</p>\r\n';
    const page = await store.createHtmlPage(owner, { topicId: topic.id, title: 'Doc', searchText: 'words', source, cover: 'lines-4' });
    const markdown = await store.createPage(owner, { topicId: topic.id, title: 'P', contentMd: 'x', cover: 'core-5' });
    const note = await store.createNote(owner, { title: `${run} on html`, topicId: topic.id, pageId: page.id });
    const all = await store.exportData(owner);
    expect(all.htmlSources[page.id]).toBe(source);
    // Only this test's rows, so the shared fixture database stays as it is.
    const backup = parseBackup(toExportJson({
      ...all,
      topics: all.topics.filter((t) => t.id === topic.id),
      pages: all.pages.filter((p) => p.topicId === topic.id),
      notes: all.notes.filter((n) => n.id === note.id),
      snippets: [], whiteboards: [], progress: [],
    }));

    await store.replaceHtmlFile(owner, topic.id, page.id, { searchText: 'later', source: 'changed since' });
    expect((await store.importBackup(owner, backup)).pages).toEqual({ sent: 2, added: 0 });
    expect(await store.getHtmlSource(owner, topic.id, page.id)).toBe('changed since');
    expect((await store.getPage(owner, topic.id, page.id))?.contentMd).toBe('later');

    await store.deleteNote(owner, note.id);
    await store.deleteTopic(owner, topic.id);
    const counts = await store.importBackup(owner, backup);
    expect(counts.pages).toEqual({ sent: 2, added: 2 });
    expect(counts.notes.added).toBe(1);
    expect(await store.getHtmlSource(owner, topic.id, page.id)).toBe(source);
    const restored = await store.getPage(owner, topic.id, page.id);
    expect(restored).toMatchObject({ format: 'html', cover: 'lines-4', contentMd: 'words', order: page.order });
    expect(Date.parse(restored!.createdAt)).toBe(Date.parse(page.createdAt));
    expect((await store.getPage(owner, topic.id, markdown.id))?.cover).toBe('core-5');
    expect((await store.getNote(owner, note.id))?.pageId).toBe(page.id);
    await store.deleteNote(owner, note.id);
    await store.deleteTopic(owner, topic.id);
  }, 30_000);

  it('saves and finds a 4.9 MB file whose text is very dense', async () => {
    const topic = await store.createTopic(owner, { name: `${run} dense`, description: '', color: '#14B8A6', visibility: 'private' });
    // Distinct two-character words: uncut, their search index would be far over the 1 MB Postgres allows.
    const words: string[] = [];
    for (let i = 0; i < 730_000; i += 1) {
      words.push(String.fromCharCode(0x4e00 + (i % 20_000), 0x4e00 + Math.floor(i / 20_000)));
    }
    const searchText = `${run}dense ${words.join(' ')}`;
    const source = `<p>${searchText}</p>`;
    const bytes = new TextEncoder().encode(source).length;
    expect(bytes).toBeGreaterThan(4.8 * 1024 * 1024);
    expect(bytes).toBeLessThanOrEqual(5 * 1024 * 1024);
    const page = await store.createHtmlPage(owner, { topicId: topic.id, title: 'Dense', searchText, source, cover: 'queue-6' });
    expect(page.contentMd).toHaveLength(200_000);
    expect((await store.getHtmlSource(owner, topic.id, page.id)) === source).toBe(true); // no 5 MB diff in the log
    expect((await store.search(owner, `${run}dense`)).map((r) => r.id)).toContain(page.id);
    await store.deleteTopic(owner, topic.id);
  }, 60_000);
});
