import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveWithDraft, takeDraft } from './drafts';
import { DRAFTS_STORAGE_KEY, readDraft } from './envelope';

let storage: Map<string, string>;
let quotaFull = false;

beforeEach(() => {
  storage = new Map();
  quotaFull = false;
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (quotaFull) throw new Error('QuotaExceededError');
        storage.set(key, value);
      },
    },
  });
});

const record = (updatedAt: string) => ({ id: 'n1', updatedAt });

describe('draft backup (M6)', () => {
  it('is written before the save starts and cleared once it succeeds', async () => {
    let seenDuringSave: unknown;
    const saved = await saveWithDraft('note:n1', { title: 'T' }, 'v1', async () => {
      seenDuringSave = readDraft('note:n1');
      return record('v2');
    });
    expect(seenDuringSave).toEqual({ value: { title: 'T' }, baseUpdatedAt: 'v1' });
    expect(saved.updatedAt).toBe('v2');
    expect(readDraft('note:n1')).toBeNull();
  });

  it('survives a failed save and comes back while the record is unchanged', async () => {
    await expect(saveWithDraft('note:n1', { title: 'T' }, 'v1', () => Promise.reject(new Error('offline')))).rejects.toThrow();
    expect(takeDraft('note:n1', 'v1')).toEqual({ title: 'T' });
  });

  it('is dropped when the record was saved since (it would overwrite newer text)', async () => {
    await expect(saveWithDraft('note:n1', { title: 'old' }, 'v1', () => Promise.reject(new Error('x')))).rejects.toThrow();
    expect(takeDraft('note:n1', 'v2')).toBeNull();
    expect(readDraft('note:n1')).toBeNull();
  });

  it('keeps drafts of different records apart', async () => {
    await expect(saveWithDraft('note:a', 1, 'v1', () => Promise.reject(new Error('x')))).rejects.toThrow();
    await saveWithDraft('note:b', 2, 'v1', async () => record('v2'));
    expect(takeDraft('note:a', 'v1')).toBe(1);
    expect(Object.keys(JSON.parse(storage.get(DRAFTS_STORAGE_KEY)!))).toEqual(['note:a']);
  });

  it('still saves when the backup does not fit in storage', async () => {
    quotaFull = true;
    const save = vi.fn(async () => record('v2'));
    await saveWithDraft('board:b1', { elements: [] }, 'v1', save);
    expect(save).toHaveBeenCalledOnce();
  });

  it('ignores an unreadable drafts key', () => {
    storage.set(DRAFTS_STORAGE_KEY, '{nope');
    expect(takeDraft('note:n1', 'v1')).toBeNull();
  });
});
