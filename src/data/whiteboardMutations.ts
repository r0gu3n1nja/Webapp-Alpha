import type { DataEnvelope, Visibility, Whiteboard } from '../types/models';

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
  const updated: Whiteboard = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() || 'Untitled whiteboard' : existing.title,
    scene: patch.scene !== undefined ? patch.scene : existing.scene,
    topicId: patch.topicId === null ? undefined : (patch.topicId ?? existing.topicId),
    pageId: patch.pageId === null ? undefined : (patch.pageId ?? existing.pageId),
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
