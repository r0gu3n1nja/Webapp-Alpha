import { canViewByShareToken } from '../auth/permissions';
import type { DataEnvelope, SharedBoard, SharedView, Snippet } from '../types/models';
import { sanitizeSharedMarkdown, type SharedKeep } from '../utils/internalLinks';

// Local twins of get_shared / get_shared_board (supabase/migrations/*_share_links.sql).
// Keep them in step: same items, same keys, same order. Notes are never included.
// Markdown fields go through sanitizeSharedMarkdown (SQL: public.share_sanitize_md).

const byUpdatedDesc = (a: { updatedAt: string }, b: { updatedAt: string }) => b.updatedAt.localeCompare(a.updatedAt);

const NOTHING_KEPT: SharedKeep = { pages: new Set(), snippets: new Set(), boards: new Set() };

const snippetFields = (s: Snippet, keep: SharedKeep) => ({
  title: s.title,
  language: s.language,
  code: s.code,
  description: sanitizeSharedMarkdown(s.description, keep),
  tags: s.tags,
  updatedAt: s.updatedAt,
});

export function buildSharedView(envelope: DataEnvelope, token: string): SharedView | null {
  const topic = envelope.topics.find((t) => canViewByShareToken(t, token));
  if (topic) {
    const pages = envelope.pages
      // HTML documents stay out until they have their own share links (v2 step 5).
      .filter((p) => p.topicId === topic.id && p.visibility === 'link' && p.format !== 'html')
      .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
    const snippets = envelope.snippets
      .filter((s) => s.topicId === topic.id && s.visibility === 'link')
      .sort(byUpdatedDesc);
    const boards = envelope.whiteboards
      .filter((w) => w.topicId === topic.id && w.visibility === 'link')
      .sort(byUpdatedDesc);
    const listed = new Set(pages.map((p) => p.id));
    const keep: SharedKeep = { pages: listed, snippets: new Set(snippets.map((s) => s.id)), boards: new Set(boards.map((w) => w.id)) };
    return {
      kind: 'topic',
      topic: {
        name: topic.name,
        description: topic.description,
        color: topic.color,
        icon: topic.icon ?? null,
        updatedAt: topic.updatedAt,
      },
      pages: pages.map((p) => ({
        id: p.id,
        title: p.title,
        contentMd: sanitizeSharedMarkdown(p.contentMd, keep),
        order: p.order,
        updatedAt: p.updatedAt,
      })),
      snippets: snippets.map((s) => ({ id: s.id, ...snippetFields(s, keep) })),
      boards: boards.map((w) => ({
        id: w.id,
        title: w.title,
        pageId: w.pageId && listed.has(w.pageId) ? w.pageId : null, // a private page stays hidden
        updatedAt: w.updatedAt,
      })),
    };
  }

  const snippet = envelope.snippets.find((s) => canViewByShareToken(s, token));
  if (snippet) {
    return { kind: 'snippet', snippet: snippetFields(snippet, NOTHING_KEPT) };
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
