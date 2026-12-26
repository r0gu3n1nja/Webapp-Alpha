import { describe, expect, it } from 'vitest';
import { migrateEnvelope } from './envelope';
import { parseBackup, validateBackup } from './ownerImport';
import { createSeedData } from './seed';

const T = '0b5c0e7e-0000-4000-8000-000000000001';
const P = '0b5c0e7e-0000-4000-8000-000000000002';
const now = '2026-01-01T00:00:00.000Z';

function backup() {
  return {
    schemaVersion: 1,
    users: [{ id: 'user-owner', name: 'O', email: 'o@example.test', role: 'owner' }],
    friends: [],
    topics: [{ id: T, ownerId: 'user-owner', visibility: 'friends', name: 'T', description: '', color: '#14B8A6', icon: 'shield', order: 0, createdAt: now, updatedAt: now }],
    pages: [{ id: P, ownerId: 'user-owner', topicId: T, visibility: 'link', shareToken: 'x', title: 'P', contentMd: '', order: 0, createdAt: now, updatedAt: now }],
    notes: [],
    snippets: [],
    whiteboards: [],
    progress: [{ userId: 'user-owner', pageId: P, completedAt: now }],
  };
}

describe('owner import validation', () => {
  it('accepts the seed data and a v1 backup (friends become private)', () => {
    expect(validateBackup(createSeedData())).toEqual([]);
    const data = parseBackup(JSON.stringify(backup()));
    expect(data.topics[0].visibility).toBe('private');
    expect(data.progress).toHaveLength(1);
  });

  it('rejects data the database would refuse, before anything is written', () => {
    const bad = backup();
    bad.topics[0].id = 'topic-1';
    bad.topics[0].color = 'teal';
    bad.topics[0].icon = 'rocket';
    bad.pages[0].topicId = 'missing';
    const problems = validateBackup(migrateEnvelope(bad));
    expect(problems.join('\n')).toMatch(/not a UUID/);
    expect(problems.join('\n')).toMatch(/#RRGGBB/);
    expect(problems.join('\n')).toMatch(/unknown icon/);
    expect(problems.join('\n')).toMatch(/its topic missing is not in the file/);
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/Nothing was imported/);
  });

  it('rejects a note or board whose page sits in another topic', () => {
    const bad = backup();
    const other = { ...bad.topics[0], id: '0b5c0e7e-0000-4000-8000-000000000003' };
    bad.topics.push(other);
    (bad.notes as object[]).push({ id: '0b5c0e7e-0000-4000-8000-000000000004', ownerId: 'user-owner', title: 'N', contentMd: '', tags: [], topicId: other.id, pageId: P, createdAt: now, updatedAt: now });
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/linked page belongs to another topic/);
  });

  it('reads v1 and v2 files from before HTML documents: Markdown pages, no files', () => {
    for (const schemaVersion of [1, 2]) {
      const data = parseBackup(JSON.stringify({ ...backup(), schemaVersion }));
      expect(data.pages.map((p) => [p.format, p.cover])).toEqual([['markdown', undefined]]);
      expect(data.htmlSources).toEqual({});
    }
  });

  it('drops an unknown format or cover', () => {
    const raw = backup();
    const pages = [{ ...raw.pages[0], format: 'pdf', cover: 'wave-9' }];
    expect(parseBackup(JSON.stringify({ ...raw, pages })).pages[0]).toMatchObject({ format: 'markdown' });
    expect('cover' in parseBackup(JSON.stringify({ ...raw, pages })).pages[0]).toBe(false);
    expect(parseBackup(JSON.stringify({ ...raw, pages: [{ ...pages[0], cover: 'grid-6' }] })).pages[0].cover).toBe('grid-6');
  });

  it('wants a valid file for every HTML page and ignores a file without one', () => {
    const raw = backup();
    const html = { ...raw, pages: [{ ...raw.pages[0], format: 'html' }] };
    const read = (htmlSources?: unknown) => () => parseBackup(JSON.stringify({ ...html, htmlSources }));
    for (const missing of [undefined, null, {}, 'x', { [P]: 1 }]) expect(read(missing)).toThrow(/HTML file is missing/);
    expect(read({ [P]: 'a\0b' })).toThrow(/null character/);
    expect(read({ [P]: 'a\ud83d b' })).toThrow(/broken character/);
    expect(read({ [P]: '\u{1F600}' })).not.toThrow();
    for (const field of ['title', 'contentMd']) {
      const pages = [{ ...html.pages[0], [field]: 'a\ude00' }];
      expect(() => parseBackup(JSON.stringify({ ...raw, pages, htmlSources: { [P]: 'x' } }))).toThrow(/title or search text contains a broken character/);
    }
    const limit = 5 * 1024 * 1024;
    expect(read({ [P]: 'é'.repeat(limit / 2) })).not.toThrow(); // two bytes each
    expect(read({ [P]: `${'é'.repeat(limit / 2)}x` })).toThrow(/larger than 5 MB/);
    expect(() => parseBackup(JSON.stringify({ ...raw, htmlSources: { [P]: 1, other: 'x' } }))).not.toThrow();
  });

  it('rejects text that is not a backup', () => {
    expect(() => parseBackup('{oops')).toThrow(/not a Learning Hub backup/);
    expect(() => parseBackup(JSON.stringify({ schemaVersion: 99 }))).toThrow(/not a Learning Hub backup/);
  });
});

