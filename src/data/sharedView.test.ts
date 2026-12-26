import { describe, expect, it } from 'vitest';
import type { DataEnvelope, Visibility } from '../types/models';
import { SHARED_CONTENT_UNAVAILABLE } from '../utils/internalLinks';
import { FIXTURE_IDS, hiddenIds, sanitizeCorpus, sanitizeExpected, sanitizeFailClosed } from './shareSanitize.fixture';
import { buildSharedBoard, buildSharedView } from './sharedView';

const T0 = '2026-01-01T00:00:00.000Z';
const T1 = '2026-01-02T00:00:00.000Z';
const stamps = (id: string) => ({ id, ownerId: 'owner', createdAt: T0, updatedAt: T0 });
const base = (id: string, visibility: Visibility, shareToken?: string) => ({ ...stamps(id), visibility, shareToken });

const TOPIC_TOKEN = 'aaaaaaaa-0000-4000-8000-000000000001';
const SNIPPET_TOKEN = 'aaaaaaaa-0000-4000-8000-000000000002';
const BOARD_TOKEN = 'aaaaaaaa-0000-4000-8000-000000000003';
const PRIVATE_TOPIC_TOKEN = 'aaaaaaaa-0000-4000-8000-000000000004'; // stale token left on a private topic

function envelope(): DataEnvelope {
  return {
    schemaVersion: 2,
    users: [{ id: 'owner', name: 'PRIVATE-owner', email: 'PRIVATE-owner@test.local' }],
    topics: [
      { ...base('t1', 'link', TOPIC_TOKEN), name: 'LINK-topic', description: 'd', color: '#14B8A6', order: 0 },
      { ...base('t2', 'private', PRIVATE_TOPIC_TOKEN), name: 'PRIVATE-topic', description: 'PRIVATE-d', color: '#DC2626', icon: 'lock', order: 1 },
    ],
    pages: [
      { ...base('p2', 'link'), topicId: 't1', title: 'LINK-page-2', contentMd: 'b', order: 1, format: 'markdown' },
      { ...base('p1', 'link'), topicId: 't1', title: 'LINK-page-1', contentMd: 'a', order: 0, format: 'markdown' },
      { ...base('p3', 'private'), topicId: 't1', title: 'PRIVATE-page', contentMd: 'PRIVATE-body', order: 2, format: 'markdown' },
      { ...base('p4', 'link'), topicId: 't2', title: 'PRIVATE-page-in-private-topic', contentMd: 'PRIVATE-x', order: 0, format: 'markdown' },
    ],
    notes: [
      { ...stamps('n1'), title: 'PRIVATE-note', contentMd: 'PRIVATE-note-body', tags: ['PRIVATE-tag'], topicId: 't1', pageId: 'p1' },
    ],
    snippets: [
      { ...base('s1', 'link', SNIPPET_TOKEN), title: 'LINK-snippet', language: 'bash', code: 'echo', description: '', tags: ['x'], topicId: 't1' },
      { ...base('s2', 'private'), title: 'PRIVATE-snippet', language: 'bash', code: 'PRIVATE-code', description: '', tags: [], topicId: 't1' },
      { ...base('s3', 'link', 'aaaaaaaa-0000-4000-8000-000000000005'), title: 'LINK-snippet-other-topic', language: 'sql', code: '', description: '', tags: [], topicId: 't2' },
    ],
    whiteboards: [
      { ...base('b1', 'link', BOARD_TOKEN), title: 'LINK-board-on-private-page', scene: { elements: [] }, topicId: 't1', pageId: 'p3' },
      { ...base('b2', 'link'), updatedAt: T1, title: 'LINK-board-on-link-page', scene: { elements: [1] }, topicId: 't1', pageId: 'p1' },
      { ...base('b3', 'private'), title: 'PRIVATE-board', scene: { text: 'PRIVATE-scene' }, topicId: 't1' },
    ],
    progress: [{ userId: 'owner', pageId: 'p1', completedAt: T0 }],
  };
}

describe('buildSharedView', () => {
  it('returns only link pages, snippets and boards of the topic, with exact keys and no notes', () => {
    const view = buildSharedView(envelope(), TOPIC_TOKEN);
    expect(view?.kind).toBe('topic');
    if (view?.kind !== 'topic') return;
    expect(Object.keys(view).sort()).toEqual(['boards', 'kind', 'pages', 'snippets', 'topic']);
    expect(Object.keys(view.topic).sort()).toEqual(['color', 'description', 'icon', 'name', 'updatedAt']);
    expect(view.topic.icon).toBeNull();
    expect(view.pages.map((p) => p.title)).toEqual(['LINK-page-1', 'LINK-page-2']);
    expect(Object.keys(view.pages[0]).sort()).toEqual(['contentMd', 'id', 'order', 'title', 'updatedAt']);
    expect(view.snippets.map((s) => s.title)).toEqual(['LINK-snippet']);
    expect(Object.keys(view.snippets[0]).sort()).toEqual(['code', 'description', 'id', 'language', 'tags', 'title', 'updatedAt']);
    expect(view.boards).toEqual([
      { id: 'b2', title: 'LINK-board-on-link-page', pageId: 'p1', updatedAt: T1 },
      { id: 'b1', title: 'LINK-board-on-private-page', pageId: null, updatedAt: T0 },
    ]);
    const json = JSON.stringify(view);
    expect(json).not.toContain('PRIVATE-');
    expect(json).not.toMatch(/ownerId|visibility|shareToken|"scene"/);
  });

  it('opens a single snippet or board by its own token, display fields only', () => {
    expect(buildSharedView(envelope(), SNIPPET_TOKEN)).toEqual({
      kind: 'snippet',
      snippet: { title: 'LINK-snippet', language: 'bash', code: 'echo', description: '', tags: ['x'], updatedAt: T0 },
    });
    expect(buildSharedView(envelope(), BOARD_TOKEN)).toEqual({
      kind: 'whiteboard',
      board: { title: 'LINK-board-on-private-page', scene: { elements: [] }, updatedAt: T0 },
    });
  });

  it('returns null for private, rotated, junk and empty tokens', () => {
    const data = envelope();
    expect(buildSharedView(data, PRIVATE_TOPIC_TOKEN)).toBeNull();
    data.topics[0].shareToken = 'aaaaaaaa-0000-4000-8000-0000000000ff'; // rotated
    expect(buildSharedView(data, TOPIC_TOKEN)).toBeNull();
    for (const junk of ['', '  ', 'nope', 't1', "' or 1=1 --"]) {
      expect(buildSharedView(data, junk)).toBeNull();
    }
  });
});

describe('buildSharedView link text (S1)', () => {
  const ids = FIXTURE_IDS;
  const corpus = sanitizeCorpus(ids);
  function sanitizeEnvelope(): DataEnvelope {
    const topicToken = 'aaaaaaaa-0000-4000-8000-000000000010';
    return {
      schemaVersion: 2,
      users: [],
      topics: [
        { ...base(ids.topic, 'link', topicToken), name: 'LINK-topic', description: '', color: '#14B8A6', order: 0 },
        { ...base(ids.otherTopic, 'link', 'aaaaaaaa-0000-4000-8000-000000000011'), name: 'Other', description: '', color: '#14B8A6', order: 1 },
      ],
      pages: [
        { ...base(ids.keptPage, 'link'), topicId: ids.topic, title: 'LINK-page', contentMd: corpus, order: 0, format: 'markdown' },
        { ...base('fail-page', 'link'), topicId: ids.topic, title: 'LINK-fail', contentMd: sanitizeFailClosed(ids), order: 1, format: 'markdown' },
        { ...base(ids.privPage, 'private'), topicId: ids.topic, title: 'PRIVATE-page', contentMd: '', order: 2, format: 'markdown' },
        { ...base(ids.otherPage, 'link'), topicId: ids.otherTopic, title: 'Other page', contentMd: '', order: 0, format: 'markdown' },
      ],
      notes: [{ ...stamps(ids.note), title: 'PRIVATE-note', contentMd: '', tags: [] }],
      snippets: [
        { ...base(ids.keptSnippet, 'link', 'aaaaaaaa-0000-4000-8000-000000000012'), title: 'LINK-snippet', language: 'bash', code: '', description: corpus, tags: [], topicId: ids.topic },
        { ...base(ids.privSnippet, 'private'), title: 'PRIVATE-snippet', language: 'bash', code: '', description: '', tags: [], topicId: ids.topic },
        { ...base(ids.otherSnippet, 'link'), title: 'Other snippet', language: 'bash', code: '', description: '', tags: [], topicId: ids.otherTopic },
      ],
      whiteboards: [
        { ...base(ids.keptBoard, 'link'), title: 'LINK-board', scene: {}, topicId: ids.topic },
        { ...base(ids.privBoard, 'private'), title: 'PRIVATE-board', scene: {}, topicId: ids.topic },
      ],
      progress: [],
    };
  }

  it('topic bundle: page Markdown and snippet descriptions carry no link text and no hidden ids', () => {
    const view = buildSharedView(sanitizeEnvelope(), 'aaaaaaaa-0000-4000-8000-000000000010');
    if (view?.kind !== 'topic') throw new Error('expected a topic view');
    expect(view.pages.map((p) => p.contentMd)).toEqual([sanitizeExpected(ids), SHARED_CONTENT_UNAVAILABLE]);
    expect(view.snippets[0].description).toBe(sanitizeExpected(ids));
    const json = JSON.stringify(view);
    expect(json).not.toContain('PRIVATE-');
    for (const id of hiddenIds(ids)) expect(json).not.toContain(id);
  });

  it('single snippet: nothing is kept, so every internal link is unavailable', () => {
    const view = buildSharedView(sanitizeEnvelope(), 'aaaaaaaa-0000-4000-8000-000000000012');
    if (view?.kind !== 'snippet') throw new Error('expected a snippet view');
    const json = JSON.stringify(view);
    expect(json).not.toContain('PRIVATE-');
    expect(view.snippet.description).not.toContain('[link]');
    for (const id of Object.values(ids)) expect(json).not.toContain(id);
  });
});

describe('buildSharedBoard', () => {
  it('returns a link board of the topic the token opens', () => {
    expect(buildSharedBoard(envelope(), TOPIC_TOKEN, 'b2')).toEqual({
      title: 'LINK-board-on-link-page',
      scene: { elements: [1] },
      updatedAt: T1,
    });
  });

  it('refuses private boards, other topics, board or snippet tokens and junk', () => {
    const data = envelope();
    data.whiteboards.push({ ...base('b4', 'link'), title: 'LINK-other', scene: {}, topicId: 't2' });
    expect(buildSharedBoard(data, TOPIC_TOKEN, 'b3')).toBeNull();
    expect(buildSharedBoard(data, TOPIC_TOKEN, 'b4')).toBeNull();
    expect(buildSharedBoard(data, PRIVATE_TOPIC_TOKEN, 'b4')).toBeNull();
    expect(buildSharedBoard(data, BOARD_TOKEN, 'b1')).toBeNull();
    expect(buildSharedBoard(data, SNIPPET_TOKEN, 'b2')).toBeNull();
    expect(buildSharedBoard(data, 'nope', 'b2')).toBeNull();
    expect(buildSharedBoard(data, TOPIC_TOKEN, 'nope')).toBeNull();
  });
});

describe('HTML documents (not shareable before step 5)', () => {
  it('leaves a link HTML page out of the bundle, and every reference to it', () => {
    const htmlId = 'bbbbbbbb-0000-4000-8000-000000000001';
    const data = envelope();
    data.pages.push({ ...base(htmlId, 'link'), topicId: 't1', title: 'PRIVATE-html', contentMd: 'PRIVATE-search-text', order: 5, format: 'html', cover: 'flow-1' });
    data.pages[1].contentMd = `See [PRIVATE-html-link](/topics/t1/${htmlId}).`;
    data.whiteboards.push({ ...base('b5', 'link'), title: 'LINK-board-on-html', scene: {}, topicId: 't1', pageId: htmlId });
    const view = buildSharedView(data, TOPIC_TOKEN);
    if (view?.kind !== 'topic') throw new Error('expected a topic view');
    expect(view.pages.map((p) => p.title)).toEqual(['LINK-page-1', 'LINK-page-2']);
    expect(view.boards.find((b) => b.id === 'b5')).toEqual({ id: 'b5', title: 'LINK-board-on-html', pageId: null, updatedAt: T0 });
    const json = JSON.stringify(view);
    expect(json).not.toContain('PRIVATE-');
    expect(json).not.toContain(htmlId);
  });
});
