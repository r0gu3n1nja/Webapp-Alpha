import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalStorageStore } from '../../data/store';
import { SEED_OWNER_ID } from '../../data/seed';
import type { User } from '../../types/models';
import { formatItemBlock } from '../../utils/itemBlock';
import { createEmbeddedItem } from './createItem';

const OWNER: User = { id: SEED_OWNER_ID, name: 'Owner', email: 'owner@example.test' };
let store: LocalStorageStore;

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    },
  });
  store = new LocalStorageStore();
});

describe('createEmbeddedItem', () => {
  it('creates a private snippet in the topic and returns its embed block', async () => {
    const block = await createEmbeddedItem(store, OWNER, { kind: 'snippet', title: ' Tail logs ', language: 'sh', code: 'tail -f x' }, 'topic-1');
    expect(block.mode).toBe('embed');
    expect(formatItemBlock(block)).toBe(`[snippet](/snippets/${block.id} "embed")`);
    const snippet = await store.getSnippet(OWNER, block.id);
    expect(snippet).toMatchObject({ title: 'Tail logs', language: 'bash', code: 'tail -f x', topicId: 'topic-1', visibility: 'private' });
    expect(snippet?.shareToken).toBeUndefined();
  });

  it('creates a private, empty board and works without a topic', async () => {
    const block = await createEmbeddedItem(store, OWNER, { kind: 'whiteboard', title: '' });
    expect(formatItemBlock(block)).toBe(`[whiteboard](/boards/${block.id} "embed")`);
    const board = await store.getWhiteboard(OWNER, block.id);
    expect(board?.topicId).toBeUndefined();
    expect(board).toMatchObject({ title: 'Untitled whiteboard', visibility: 'private', scene: { elements: [] } });
    expect(board?.shareToken).toBeUndefined();
  });

  it('refuses a signed-out viewer and creates nothing', async () => {
    const before = (await store.getSnippets(OWNER)).length;
    await expect(createEmbeddedItem(store, null, { kind: 'snippet', title: 'x', language: 'bash', code: '' })).rejects.toThrow();
    expect((await store.getSnippets(OWNER)).length).toBe(before);
  });
});
