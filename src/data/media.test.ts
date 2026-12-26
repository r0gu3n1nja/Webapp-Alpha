import { describe, expect, it } from 'vitest';
import type { Page, Snippet, Topic, Note } from '../types/models';
import { batchMediaUrls, extractMediaNames, findUnusedMedia, isMediaShared, MEDIA_UNUSED_GRACE_MS, mediaSrc, readMediaSrc } from './media';

const N = (i: number, ext = 'webp') => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}.${ext}`;
const base = { ownerId: 'o', createdAt: '', updatedAt: '' };
const topic = (id: string, visibility: Topic['visibility']): Topic => ({ ...base, id, visibility, name: id, description: '', color: '#000000', order: 0 });
const page = (id: string, topicId: string, visibility: Page['visibility'], contentMd: string): Page => ({ ...base, id, topicId, visibility, title: id, contentMd, order: 0, format: 'markdown' });
const snippet = (id: string, visibility: Snippet['visibility'], description: string): Snippet => ({ ...base, id, visibility, title: id, language: 'bash', code: '', description, tags: [] });
const note = (id: string, contentMd: string): Note => ({ ...base, id, title: id, contentMd, tags: [] });
const img = (i: number, ext?: string) => `![x](${mediaSrc(N(i, ext))})`;

describe('media references', () => {
  it('reads only well-formed media: sources', () => {
    expect(readMediaSrc(`media:${N(1)}`)).toBe(N(1));
    expect(readMediaSrc(`media:${N(1, 'jpg')}`)).toBe(N(1, 'jpg'));
    for (const src of [N(1), `media:${N(1, 'png')}`, 'media:../x.webp', `media:a/${N(1)}`, `media:${N(1).toUpperCase()}`, 'https://x/y.webp', undefined, null, '']) {
      expect(readMediaSrc(src)).toBeNull();
    }
  });

  it('extracts each distinct name once, across texts', () => {
    expect(extractMediaNames(`${img(1)} and ${img(2, 'jpg')} ${img(1)}`, img(3), 'media:nope.webp')).toEqual([N(1), N(2, 'jpg'), N(3)]);
  });
});

describe('isMediaShared (twin of private.media_is_shared)', () => {
  const data = {
    topics: [topic('lt', 'link'), topic('pt', 'private')],
    pages: [page('p1', 'lt', 'link', img(1)), page('p2', 'lt', 'private', img(2)), page('p3', 'pt', 'link', img(3))],
    snippets: [snippet('s1', 'link', img(5)), snippet('s2', 'private', img(6))],
  };
  it.each([
    [1, true, 'link page in a link topic'],
    [2, false, 'private page in a link topic'],
    [3, false, 'link page in a private topic'],
    [4, false, 'not referenced (a note would be here)'],
    [5, true, 'link snippet description'],
    [6, false, 'private snippet'],
  ])('file %i → %s (%s)', (i, expected) => {
    expect(isMediaShared(N(i), data)).toBe(expected);
  });
  it('does not count an HTML page, whatever its search text says', () => {
    const html: Page = { ...page('p4', 'lt', 'link', img(7)), format: 'html' };
    expect(isMediaShared(N(7), { ...data, pages: [html] })).toBe(false);
  });
  it('refuses malformed names', () => {
    expect(isMediaShared('', data)).toBe(false);
    expect(isMediaShared(N(1).replace('.webp', ''), data)).toBe(false);
  });
});

describe('findUnusedMedia', () => {
  const now = Date.parse('2026-12-04T12:00:00Z');
  const old = new Date(now - MEDIA_UNUSED_GRACE_MS - 1).toISOString();
  const fresh = new Date(now - MEDIA_UNUSED_GRACE_MS + 60_000).toISOString();
  const files = [1, 2, 3, 4, 5].map((i) => ({ name: N(i), size: i, createdAt: old }));
  it('keeps files used by pages (any visibility), notes and snippet descriptions; skips fresh uploads', () => {
    const data = { pages: [page('p', 't', 'private', img(1))], notes: [note('n', img(2))], snippets: [snippet('s', 'private', img(3))] };
    expect(findUnusedMedia([...files, { name: N(6), size: 6, createdAt: fresh }], data, now).map((f) => f.name)).toEqual([N(4), N(5)]);
  });
});

describe('batchMediaUrls', () => {
  it('asks once per tick for every name, and gives undefined for missing names or a failed call', async () => {
    const calls: string[][] = [];
    const lookup = batchMediaUrls(async (names) => (calls.push(names), { [N(1)]: 'u1' }));
    expect(await Promise.all([lookup(N(1)), lookup(N(2)), lookup(N(1))])).toEqual(['u1', undefined, 'u1']);
    expect(calls).toEqual([[N(1), N(2)]]);
    const failing = batchMediaUrls(async () => {
      throw new Error('offline');
    });
    expect(await failing(N(1))).toBeUndefined();
  });
});
