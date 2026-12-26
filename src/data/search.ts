import { canEdit } from '../auth/permissions';
import type { DataEnvelope, SearchResult, SearchResultType, Viewer, Visibility } from '../types/models';
import { capSearchText } from './htmlDocuments';

// TS twin of public.search_workspace (supabase/migrations/*_search.sql), used by the local demo.
// Same words, prefix rule, partial-match rule, limits and row shape: keep the two in step.

/** Marks a match inside `excerpt` (the UI splits on these; never rendered as HTML). */
export const MATCH_START = '\u0002';
export const MATCH_END = '\u0003';

const MAX_RESULTS = 50;
const PARTIAL_BELOW = 5;
const MAX_WORDS = 8;
const MAX_QUERY = 200;
const SEPARATORS = /[\x01-\x2F\x3A-\x40\x5B-\x60\x7B-\x7F]+/g;
const MARKERS = /[\u0002\u0003]/g;

/** One row of search_workspace. */
export interface SearchRow {
  kind: SearchResultType;
  id: string;
  topic_id: string | null;
  title: string;
  topic_name: string | null;
  language: string | null;
  excerpt: string;
  visibility: Visibility | null;
  updated_at: string;
  partial: boolean;
}

/** Plain words: `[text](destination)` keeps the text; ASCII punctuation and spaces separate words. */
export function searchWords(text: string): string {
  return text.replace(/\]\([^)]*\)/g, '] ').replace(SEPARATORS, ' ');
}

function words(text: string): string[] {
  return searchWords(text).toLowerCase().split(' ').filter(Boolean);
}

/** The text written on a board: every text element of the scene. */
export function boardText(scene: unknown): string {
  const elements = (scene as { elements?: unknown } | null)?.elements;
  if (!Array.isArray(elements)) return '';
  return elements
    .filter((e): e is { type: string; text: unknown } => (e as { type?: unknown })?.type === 'text')
    .map((e) => (typeof e.text === 'string' ? e.text : ''))
    .join(' ');
}

/** About 120 characters around the first case-insensitive occurrence of `needle`, marked. */
export function searchExcerpt(body: string, needle: string): string {
  const text = body.replace(MARKERS, '');
  return excerptAt(text, text.toLowerCase().indexOf(needle.toLowerCase()), needle.length);
}

function excerptAt(text: string, pos: number, length: number): string {
  if (pos < 0) return text.slice(0, 120);
  return (
    text.slice(Math.max(pos - 50, 0), pos) + MATCH_START + text.slice(pos, pos + length) + MATCH_END +
    text.slice(pos + length, pos + length + 60)
  );
}

/** Excerpt around the first body word that starts with a query word (stands in for ts_headline). */
function wordExcerpt(body: string, queryWords: string[]): string {
  const text = body.replace(MARKERS, '');
  const lower = text.toLowerCase();
  for (const match of lower.matchAll(/[^\x01-\x2F\x3A-\x40\x5B-\x60\x7B-\x7F]+/g)) {
    if (queryWords.some((w) => match[0].startsWith(w))) {
      return excerptAt(text, match.index, match[0].length);
    }
  }
  return text.slice(0, 120);
}

interface Candidate {
  row: Omit<SearchRow, 'excerpt' | 'partial'>;
  title: string;
  body: string; // indexed body text (as in the search_doc index)
  excerptBody?: string; // excerpt source for a full-text match when it differs from body (ts_headline input)
  partialBody: string; // excerpt source for a partial match
  fields: string[]; // fields a partial match looks in, each on its own (ILIKE per column)
}

function candidates(data: DataEnvelope): Candidate[] {
  const topics = new Map(data.topics.map((t) => [t.id, t]));
  const topicName = (id?: string) => (id ? topics.get(id)?.name ?? null : null);
  const tags = (list: string[]) => list.join(' ');
  const base = (kind: SearchResultType, item: { id: string; updatedAt: string }) => ({
    kind,
    id: item.id,
    updated_at: item.updatedAt,
  });
  return [
    ...data.topics.map((t) => ({
      row: { ...base('topic', t), topic_id: null, title: t.name, topic_name: null, language: null, visibility: t.visibility },
      title: t.name,
      body: t.description,
      partialBody: `${t.name}\n${t.description}`,
      fields: [t.name, t.description],
    })),
    ...data.pages.flatMap((p) => {
      const topic = topics.get(p.topicId);
      if (!topic) return [];
      const visibility: Visibility = p.visibility === 'link' && topic.visibility === 'link' ? 'link' : 'private';
      return [{
        row: { ...base('page', p), topic_id: p.topicId, title: p.title, topic_name: topic.name, language: null, visibility },
        title: p.title,
        body: p.contentMd,
        partialBody: `${p.title}\n${p.contentMd}`,
        fields: [p.title, p.contentMd],
      }];
    }),
    ...data.notes.map((n) => ({
      row: { ...base('note', n), topic_id: n.topicId ?? null, title: n.title, topic_name: topicName(n.topicId), language: null, visibility: null },
      title: n.title,
      body: `${tags(n.tags)} ${n.contentMd}`,
      excerptBody: n.contentMd,
      partialBody: `${n.title}\n${tags(n.tags)}\n${n.contentMd}`,
      fields: [n.title, n.contentMd, tags(n.tags)],
    })),
    ...data.snippets.map((s) => ({
      row: { ...base('snippet', s), topic_id: s.topicId ?? null, title: s.title, topic_name: topicName(s.topicId), language: s.language, visibility: s.visibility },
      title: s.title,
      body: `${s.language} ${tags(s.tags)} ${s.description}\n${s.code}`,
      excerptBody: `${s.description}\n${s.code}`,
      partialBody: `${s.title}\n${s.description}\n${s.code}`,
      fields: [s.title, s.description, s.code, s.language, tags(s.tags)],
    })),
    ...data.whiteboards.map((b) => ({
      row: { ...base('whiteboard', b), topic_id: b.topicId ?? null, title: b.title, topic_name: topicName(b.topicId), language: null, visibility: b.visibility },
      title: b.title,
      body: boardText(b.scene),
      partialBody: `${b.title}\n${boardText(b.scene)}`,
      fields: [b.title, boardText(b.scene)],
    })),
  ];
}

const byUpdated = (a: { row: { updated_at: string } }, b: { row: { updated_at: string } }) =>
  b.row.updated_at.localeCompare(a.row.updated_at);

/**
 * Owner-only search over the local envelope, mirroring search_workspace: every query word must
 * start some word of the item (title ranks above body), at most 50 rows; fewer than 5 adds items
 * holding the whole query as a substring, marked `partial`, below.
 */
export function runOwnerSearch(data: DataEnvelope, viewer: Viewer, query: string): SearchRow[] {
  const text = query.trim().slice(0, MAX_QUERY);
  if (!text || !viewer) return [];
  const queryWords = words(text).slice(0, MAX_WORDS);
  if (queryWords.length === 0) return [];

  // Only the viewer's own rows, as row-level security does on Supabase.
  const own = <T extends { ownerId: string }>(list: T[]) => list.filter((item) => canEdit(viewer, item));
  const all = candidates({
    ...data,
    topics: own(data.topics),
    pages: own(data.pages),
    notes: own(data.notes),
    snippets: own(data.snippets),
    whiteboards: own(data.whiteboards),
  });
  const startsAny = (list: string[], w: string) => list.some((x) => x.startsWith(w));
  const full = all
    .map((c) => {
      const titleWords = words(capSearchText(c.title)); // capped like private.search_doc
      const bodyWords = words(capSearchText(c.body));
      const matches = queryWords.every((w) => startsAny(titleWords, w) || startsAny(bodyWords, w));
      return { ...c, matches, titleHits: queryWords.filter((w) => startsAny(titleWords, w)).length };
    })
    .filter((c) => c.matches)
    .sort((a, b) => b.titleHits - a.titleHits || byUpdated(a, b))
    .slice(0, MAX_RESULTS);

  const rows: SearchRow[] = full.map((c) => ({ ...c.row, excerpt: wordExcerpt(c.excerptBody ?? c.body, queryWords), partial: false }));
  if (rows.length >= PARTIAL_BELOW || text.length < 2) return rows;

  const found = new Set(full.map((c) => `${c.row.kind}:${c.row.id}`));
  const needle = text.toLowerCase();
  const partial = all
    .filter((c) => !found.has(`${c.row.kind}:${c.row.id}`) && c.fields.some((f) => f.toLowerCase().includes(needle)))
    .sort(byUpdated)
    .slice(0, MAX_RESULTS - rows.length);
  return [...rows, ...partial.map((c) => ({ ...c.row, excerpt: searchExcerpt(c.partialBody, text), partial: true }))];
}

/** A search row as the app shows it (link, subtitle). Same for both backends. */
export function searchRowToResult(row: SearchRow): SearchResult {
  const topic = row.topic_name ?? undefined;
  const href = {
    topic: `/topics/${row.id}`,
    page: `/topics/${row.topic_id}/${row.id}`,
    note: `/notes/${row.id}`,
    snippet: `/snippets/${row.id}`,
    whiteboard: `/boards/${row.id}`,
  }[row.kind];
  const subtitle =
    row.kind === 'snippet' ? (topic ? `${row.language} · ${topic}` : row.language ?? undefined) : topic;
  return {
    id: row.id,
    type: row.kind,
    title: row.title,
    subtitle,
    href,
    visibility: row.visibility ?? undefined,
    updatedAt: row.updated_at,
    excerpt: row.excerpt,
    partial: row.partial,
  };
}
