import { describe, expect, it } from 'vitest';
import type { Backup, DataEnvelope } from '../types/models';
import { createSeedData } from './seed';
import { exportFileName, imageParts, relativeImages, toExportJson, toMarkdownEntries } from './exportData';
import { parseBackup } from './ownerImport';
import { zipParts } from '../utils/zip';

const IMG = '00000000-0000-4000-8000-000000000001.webp';
const at = '2026-12-03T10:00:00.000Z';
const base = { ownerId: 'o', createdAt: at, updatedAt: at };

const data: DataEnvelope = {
  schemaVersion: 2,
  users: [],
  topics: [
    { ...base, id: 't2', name: 'Second', description: '', color: '#14B8A6', order: 2, visibility: 'private' },
    { ...base, id: 't1', name: 'Splunk Basics', description: 'About Splunk', color: '#14B8A6', order: 1, visibility: 'link', shareToken: 'SECRET-TOKEN-1' },
  ],
  pages: [
    { ...base, id: 'p2', topicId: 't1', title: 'Same', contentMd: `![a](media:${IMG})`, order: 2, format: 'markdown', visibility: 'private' },
    { ...base, id: 'p1', topicId: 't1', title: 'Same', contentMd: '# Own heading\n\nText', order: 1, format: 'markdown', visibility: 'link' },
  ],
  notes: [{ ...base, id: 'n1', title: 'Ideas 学习', contentMd: `See ![x](media:${IMG}).`, tags: ['a', 'b'] }],
  snippets: [
    { ...base, id: 's1', title: 'Fence', language: 'md', code: 'a ``` b', description: 'Has backticks', tags: [], visibility: 'link', shareToken: 'SECRET-TOKEN-2' },
  ],
  whiteboards: [
    { ...base, id: 'b1', title: 'Board', scene: { elements: [{ id: 'e', type: 'text', text: 'hi' }], appState: { viewBackgroundColor: '#fff', zoom: 2 } }, visibility: 'link', shareToken: 'SECRET-TOKEN-3' },
  ],
  progress: [],
};

const files = () => Object.fromEntries(toMarkdownEntries(data).map((e) => [e.path, e.data as string]));

describe('JSON export', () => {
  it('leaves out share tokens and stamps the time', () => {
    const json = toExportJson(data, new Date(at));
    expect(json).not.toContain('SECRET-TOKEN');
    expect(json).not.toContain('shareToken');
    expect(JSON.parse(json).exportedAt).toBe(at);
  });

  it('is a backup the import accepts (seed data round trip)', () => {
    const seed = createSeedData();
    const back = parseBackup(toExportJson(seed));
    expect(back.pages.map((p) => p.contentMd)).toEqual(seed.pages.map((p) => p.contentMd));
    expect(back.whiteboards.map((b) => b.scene)).toEqual(seed.whiteboards.map((b) => b.scene));
    expect(back.topics.every((t) => t.shareToken === undefined)).toBe(true);
  });
});

describe('Markdown export', () => {
  it('lays out topics and pages in order, with unique names', () => {
    expect(Object.keys(files())).toEqual([
      'topics/01-splunk-basics/README.md',
      'topics/01-splunk-basics/01-same.md',
      'topics/01-splunk-basics/02-same.md',
      'notes/ideas-学习.md',
      'snippets/fence.md',
      'boards/board.excalidraw',
      'README.md',
    ]); // the empty second topic writes nothing
  });

  it('adds a title only when the page has no heading of its own', () => {
    expect(files()['topics/01-splunk-basics/01-same.md']).toBe('# Own heading\n\nText');
    expect(files()['topics/01-splunk-basics/02-same.md']).toBe(`# Same\n\n![a](../../images/${IMG})`);
  });

  it('points image references at images/ relative to each file', () => {
    expect(files()['notes/ideas-学习.md']).toBe(`# Ideas 学习\n\nTags: a, b\n\nSee ![x](../images/${IMG}).`);
    expect(relativeImages(`media:${IMG} media:not-a-file.webp`, 'README.md')).toBe(`images/${IMG} media:not-a-file.webp`);
  });

  it('fences snippet code longer than any backtick run inside it', () => {
    expect(files()['snippets/fence.md']).toBe('# Fence\n\nHas backticks\n\n````md\na ``` b\n````\n');
  });

  it('writes boards as Excalidraw files with only the background kept from appState', () => {
    expect(JSON.parse(files()['boards/board.excalidraw'])).toEqual({
      type: 'excalidraw', version: 2, source: 'learning-hub',
      elements: [{ id: 'e', type: 'text', text: 'hi' }], appState: { viewBackgroundColor: '#fff' }, files: {},
    });
  });
});

describe('images export', () => {
  it('splits files into parts below the limit; a large file gets its own part', () => {
    const f = (name: string, size: number) => ({ name, size, createdAt: at });
    expect(imageParts([f('a', 60), f('b', 50), f('c', 200), f('d', 10)], 100).map((p) => p.map((x) => x.name))).toEqual([
      ['a'], ['b'], ['c'], ['d'],
    ]);
    expect(imageParts([f('a', 40), f('b', 50), f('c', 20)], 100).map((p) => p.map((x) => x.name))).toEqual([['a', 'b'], ['c']]);
    expect(imageParts([])).toEqual([]);
  });

  it('names files by date', () => {
    expect(exportFileName('images-1', 'zip', new Date(at))).toBe('learning-hub-images-1-2026-12-03.zip');
  });
});

describe('HTML documents in the exports', () => {
  const source = `\uFEFF<!doctype html>\r\n<img src="media:${IMG}"><p>\u{1F600} 学习</p>\r\n`;
  const withHtml: Backup = {
    ...data,
    pages: [...data.pages, { ...base, id: 'p3', topicId: 't1', title: 'My File', contentMd: 'search text', order: 3, visibility: 'private', format: 'html', cover: 'map-2' }],
    htmlSources: { p3: source },
  };

  it('writes the file byte for byte as .html, with no title or image rewriting', () => {
    const entry = toMarkdownEntries(withHtml).find((e) => e.path === 'topics/01-splunk-basics/03-my-file.html');
    expect(entry?.data).toBe(source);
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(zipParts([entry!])[1]);
    expect(text).toBe(source);
    expect(toMarkdownEntries(withHtml).some((e) => String(e.data).includes('search text'))).toBe(false);
  });

  it('refuses to write an export without the file', () => {
    expect(() => toMarkdownEntries({ ...withHtml, htmlSources: {} })).toThrow('could not be read');
  });

  it('puts format, cover and file in the JSON', () => {
    const json = JSON.parse(toExportJson(withHtml)) as Backup;
    expect(json.pages[2]).toMatchObject({ format: 'html', cover: 'map-2' });
    expect(json.htmlSources).toEqual({ p3: source });
  });
});
