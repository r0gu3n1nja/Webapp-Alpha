import type { DataStore } from '../../data/store';
import type { Viewer } from '../../types/models';
import type { ItemBlock } from '../../utils/itemBlock';

export type NewItemInput =
  | { kind: 'snippet'; title: string; language: string; code: string }
  | { kind: 'whiteboard'; title: string };

/** Creates a private snippet or board in the editor's topic (if any) and returns its embed block. */
export async function createEmbeddedItem(
  store: DataStore,
  viewer: Viewer,
  input: NewItemInput,
  topicId?: string,
): Promise<ItemBlock> {
  // Always private: like "Save as snippet", nothing new is shared until the Owner publishes it.
  const item =
    input.kind === 'snippet'
      ? await store.createSnippet(viewer, { title: input.title, language: input.language, code: input.code, topicId, visibility: 'private' })
      : await store.createWhiteboard(viewer, { title: input.title, topicId, visibility: 'private' });
  return { kind: input.kind, id: item.id, mode: 'embed' };
}
