import type { DataEnvelope, User, Visibility, Whiteboard } from '../types/models';
import type { CreateWhiteboardInput } from './store';

export function newWhiteboard(owner: User, input: CreateWhiteboardInput): Whiteboard {
  const now = new Date().toISOString();
  const visibility = input.visibility ?? 'private';
  return {
    id: crypto.randomUUID(),
    ownerId: owner.id,
    visibility,
    shareToken: visibility === 'link' ? crypto.randomUUID() : undefined,
    title: input.title.trim() || 'Untitled whiteboard',
    scene: { elements: [] }, // no background: the canvas follows the app theme
    topicId: input.topicId,
    pageId: input.pageId,
    createdAt: now,
    updatedAt: now,
  };
}

export interface UpdateWhiteboardPatch {
  title?: string;
  scene?: unknown;
  topicId?: string | null;
  pageId?: string | null;
  visibility?: Visibility;
}

export function applyUpdateWhiteboard(
  envelope: DataEnvelope,
  whiteboardId: string,
  patch: UpdateWhiteboardPatch,
): { nextEnvelope: DataEnvelope; updated: Whiteboard } {
  const existing = envelope.whiteboards.find((item) => item.id === whiteboardId);
  if (!existing) {
    throw new Error('Whiteboard not found.');
  }

  const nextVisibility = patch.visibility ?? existing.visibility;
  const nextTopicId = patch.topicId === null ? undefined : (patch.topicId ?? existing.topicId);
  let nextPageId = patch.pageId === null ? undefined : (patch.pageId ?? existing.pageId);

  // If topic changed or cleared, keep the page only if it belongs to the new topic (same as notes)
  if (patch.topicId !== undefined && patch.pageId === undefined && nextPageId) {
    const pageMatchesTopic =
      !!nextTopicId &&
      envelope.pages.some((page) => page.id === nextPageId && page.topicId === nextTopicId);
    if (!pageMatchesTopic) {
      nextPageId = undefined;
    }
  }

  const updated: Whiteboard = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() || 'Untitled whiteboard' : existing.title,
    scene: patch.scene !== undefined ? patch.scene : existing.scene,
    topicId: nextTopicId,
    pageId: nextPageId,
    visibility: nextVisibility,
    shareToken: nextVisibility === 'link' ? (existing.shareToken ?? crypto.randomUUID()) : undefined,
    updatedAt: new Date().toISOString(),
  };

  return {
    updated,
    nextEnvelope: {
      ...envelope,
      whiteboards: envelope.whiteboards.map((item) => (item.id === whiteboardId ? updated : item)),
    },
  };
}

export function applyDeleteWhiteboard(envelope: DataEnvelope, whiteboardId: string): DataEnvelope {
  return {
    ...envelope,
    whiteboards: envelope.whiteboards.filter((item) => item.id !== whiteboardId),
  };
}
