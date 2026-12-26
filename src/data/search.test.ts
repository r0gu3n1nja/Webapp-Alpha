import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../types/models';
import { SEED_OWNER_ID } from './seed';
import { MATCH_END, MATCH_START, boardText, searchExcerpt, searchRowToResult, searchWords } from './search';
import { createParityItems, parityCases, parityOutcome } from './searchParity.fixture';
import type { ParityIds } from './searchParity.fixture';
import { LocalStorageStore } from './store';

const OWNER: User = { id: SEED_OWNER_ID, name: 'Owner', email: 'owner@example.test' };
const STRANGER: User = { id: 'user-stranger', name: 'Stranger', email: 'stranger@example.test' };

let store: LocalStorageStore;
let ids: ParityIds;

beforeEach(async () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    },
  });
  store = new LocalStorageStore();
  ids = await createParityItems(store, OWNER, 'local');
});

describe('local search (twin of search_workspace)', () => {
  it('answers every parity case like search_workspace', async () => {
    for (const c of parityCases(ids)) {
      expect(parityOutcome(await store.search(OWNER, c.q), ids), c.q).toEqual({ full: [...c.full].sort(), partial: [...c.partial].sort() });
    }
  });

  it('is Owner-only', async () => {
    expect(await store.search(STRANGER, 'zebrafish')).toEqual([]);
    expect(await store.search(STRANGER, 'type')).toEqual([]);
    expect(await store.search(null, 'zebrafish')).toEqual([]);
  });

  it('marks matches in excerpts', async () => {
    const [partial] = (await store.search(OWNER, 'type')).filter((r) => r.id === ids.basics);
    expect(partial.excerpt).toContain(`source${MATCH_START}type${MATCH_END} first`);
    const [full] = (await store.search(OWNER, 'sourcet')).filter((r) => r.id === ids.basics);
    expect(full.excerpt).toContain(`${MATCH_START}sourcetype${MATCH_END}`);
  });

  it('marks the matching word, not an earlier substring of another word', async () => {
    const snippet = await store.createSnippet(OWNER, { title: 'x', description: 'grouped by sourcetype then type=Usage' });
    const [hit] = (await store.search(OWNER, 'type')).filter((r) => r.id === snippet.id);
    expect(hit.partial).toBe(false);
    expect(hit.excerpt).toContain(`sourcetype then ${MATCH_START}type${MATCH_END}=Usage`);
  });

  it('ranks a title match above a body match', async () => {
    const order = (await store.search(OWNER, 'count')).map((r) => r.id).filter((id) => id === ids.snippet || id === ids.basics);
    expect(order).toEqual([ids.snippet, ids.basics]);
  });

  it('adds no partial matches once 5 full-text matches exist, and caps results at 50', async () => {
    const topic = await store.createTopic(OWNER, { name: 'Bulk', description: '', color: '#14B8A6', visibility: 'private' });
    for (let i = 0; i < 60; i += 1) await store.createPage(OWNER, { topicId: topic.id, title: `Typewriter ${i}` });
    const results = await store.search(OWNER, 'type');
    expect(results).toHaveLength(50);
    expect(results.some((r) => r.partial)).toBe(false);
  });

  it('finds words in the first 200,000 characters only, like private.search_doc', async () => {
    const contentMd = `earlymark ${'x '.repeat(100_000)} latemark`;
    const page = await store.createPage(OWNER, { topicId: ids.topic, title: 'Long', contentMd });
    expect((await store.search(OWNER, 'earlymark')).map((r) => [r.id, r.partial])).toEqual([[page.id, false]]);
    expect((await store.search(OWNER, 'latemark')).map((r) => [r.id, r.partial])).toEqual([[page.id, true]]);
  });

  it('returns nothing for blank or word-less queries', async () => {
    expect(await store.search(OWNER, '   ')).toEqual([]);
    expect(await store.search(OWNER, '!!!')).toEqual([]);
  });
});

describe('search helpers', () => {
  it('splits words like the SQL: link destinations dropped, ASCII punctuation separates', () => {
    expect(searchWords('See [a b](/topics/x "t") and index=main my_var café').split(' ').filter(Boolean)).toEqual([
      'See', 'a', 'b', 'and', 'index', 'main', 'my', 'var', 'café',
    ]);
  });

  it('reads board text from text elements only', () => {
    expect(boardText({ elements: [{ type: 'text', text: 'a' }, { type: 'rectangle' }, { type: 'text', text: 'b' }] })).toBe('a b');
    expect(boardText(null)).toBe('');
    expect(boardText({ elements: 'junk' })).toBe('');
  });

  it('cuts an excerpt around the match and strips stray markers', () => {
    const body = `${'x'.repeat(80)} needle ${MATCH_START}${'y'.repeat(80)}`;
    const out = searchExcerpt(body, 'NEEDLE');
    expect(out).toBe(`${'x'.repeat(49)} ${MATCH_START}needle${MATCH_END} ${'y'.repeat(59)}`);
    expect(searchExcerpt('abc', 'zzz')).toBe('abc');
  });

  it('maps rows to links and subtitles', () => {
    const row = { id: 'p', topic_id: 't', title: 'T', topic_name: 'Topic', language: null, excerpt: '', visibility: null, updated_at: '', partial: false };
    expect(searchRowToResult({ ...row, kind: 'page' }).href).toBe('/topics/t/p');
    expect(searchRowToResult({ ...row, kind: 'snippet', language: 'bash' }).subtitle).toBe('bash · Topic');
    expect(searchRowToResult({ ...row, kind: 'snippet', language: 'bash', topic_name: null }).subtitle).toBe('bash');
    expect(searchRowToResult({ ...row, kind: 'whiteboard' }).href).toBe('/boards/p');
    expect(searchRowToResult({ ...row, kind: 'note' }).visibility).toBeUndefined();
  });
});
