import { canViewByShareToken } from '../auth/permissions';
import type { DataEnvelope, SharedBoard, SharedView, Snippet } from '../types/models';

// Local twins of get_shared / get_shared_board (supabase/migrations/*_share_links.sql).
// Keep them in step: same items, same keys, same order. Notes are never included.

const byUpdatedDesc = (a: { updatedAt: string }, b: { updatedAt: string }) => b.updatedAt.localeCompare(a.updatedAt);

const snippetFields = (s: Snippet) => ({
  title: s.title,
  language: s.language,
  code: s.code,
  description: s.description,
  tags: s.tags,
  updatedAt: s.updatedAt,
});

export function buildSharedView(envelope: DataEnvelope, token: string): SharedView | null {
  const topic = envelope.topics.find((t) => canViewByShareToken(t, token));
  if (topic) {
    const pages = envelope.pages
      .filter((p) => p.topicId === topic.id && p.visibility === 'link')
      .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
    const listed = new Set(pages.map((p) => p.id));
    return {
      kind: 'topic',
      topic: {
        name: topic.name,
        description: topic.description,
        color: topic.color,
        icon: topic.icon ?? null,
        updatedAt: topic.updatedAt,
      },
      pages: pages.map((p) => ({ id: p.id, title: p.title, contentMd: p.contentMd, order: p.order, updatedAt: p.updatedAt })),
      snippets: envelope.snippets
        .filter((s) => s.topicId === topic.id && s.visibility === 'link')
        .sort(byUpdatedDesc)
        .map((s) => ({ id: s.id, ...snippetFields(s) })),
      boards: envelope.whiteboards
        .filter((w) => w.topicId === topic.id && w.visibility === 'link')
        .sort(byUpdatedDesc)
        .map((w) => ({
          id: w.id,
          title: w.title,
          pageId: w.pageId && listed.has(w.pageId) ? w.pageId : null, // a private page stays hidden
          updatedAt: w.updatedAt,
        })),
    };
  }

  const snippet = envelope.snippets.find((s) => canViewByShareToken(s, token));
  if (snippet) {
    return { kind: 'snippet', snippet: snippetFields(snippet) };
  }

  const board = envelope.whiteboards.find((w) => canViewByShareToken(w, token));
  return board ? { kind: 'whiteboard', board: { title: board.title, scene: board.scene, updatedAt: board.updatedAt } } : null;
}

/** A link board of the link topic this token opens (scenes stay out of the topic bundle). */
export function buildSharedBoard(envelope: DataEnvelope, token: string, boardId: string): SharedBoard | null {
  const topic = envelope.topics.find((t) => canViewByShareToken(t, token));
  const board = topic && envelope.whiteboards.find((w) => w.id === boardId && w.topicId === topic.id && w.visibility === 'link');
  return board ? { title: board.title, scene: board.scene, updatedAt: board.updatedAt } : null;
}
