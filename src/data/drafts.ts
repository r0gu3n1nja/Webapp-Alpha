import { readDraft, writeDraft } from './envelope';

/**
 * Saves through `save` while a synchronous draft backup covers the request: written before it
 * starts, cleared when it succeeds. A tab closed mid-request (or a failed save) leaves the draft.
 */
export async function saveWithDraft<T extends { updatedAt: string }>(
  key: string,
  value: unknown,
  baseUpdatedAt: string,
  save: () => Promise<T>,
): Promise<T> {
  writeDraft(key, { value, baseUpdatedAt });
  const saved = await save();
  writeDraft(key, null);
  return saved;
}

/**
 * The unsaved draft for a record, if the record has not been saved since the draft was made.
 * A draft older than the stored record is dropped.
 */
export function takeDraft<T>(key: string, updatedAt: string): T | null {
  const draft = readDraft(key);
  if (!draft) {
    return null;
  }
  if (draft.baseUpdatedAt !== updatedAt) {
    writeDraft(key, null);
    return null;
  }
  return draft.value as T;
}
