import type { SharedView } from '../types/models';
import { readItemBlock } from './itemBlock';
import { UNAVAILABLE_ITEM_LABEL } from './unavailableItem';

export interface InternalLinkResolution {
  accessible: boolean;
  label: string;
  /** Where the link goes when it differs from its href (share pages). */
  to?: string;
}

/** Titles the current viewer may see, keyed by id (pages by `topicId/pageId`). */
export interface AccessibleTitleIndex {
  topics: Map<string, string>;
  pages: Map<string, string>;
  notes: Map<string, string>;
  snippets: Map<string, string>;
  whiteboards: Map<string, string>;
}

type ItemKind = 'topic' | 'page' | 'note' | 'snippet' | 'board';

const INTERNAL_PATHS: ReadonlyArray<[RegExp, ItemKind, keyof AccessibleTitleIndex]> = [
  [/^\/boards\/([^/?#]+)$/, 'board', 'whiteboards'],
  [/^\/topics\/([^/?#]+)\/([^/?#]+)$/, 'page', 'pages'],
  [/^\/topics\/([^/?#]+)$/, 'topic', 'topics'],
  [/^\/notes\/([^/?#]+)$/, 'note', 'notes'],
  [/^\/snippets\/([^/?#]+)$/, 'snippet', 'snippets'],
];

const UNAVAILABLE: InternalLinkResolution = { accessible: false, label: UNAVAILABLE_ITEM_LABEL };

/** The item an internal href points at: its kind, index key (pages: `topicId/pageId`) and own id. */
function matchInternalHref(href: string) {
  const trimmed = href.trim();
  if (!trimmed.startsWith('/')) {
    return null;
  }
  const cleanPath = trimmed.split(/[?#]/)[0];
  for (const [pattern, kind, indexKey] of INTERNAL_PATHS) {
    const match = pattern.exec(cleanPath);
    if (match) {
      return { kind, indexKey, key: match.slice(1).join('/'), id: match[match.length - 1] };
    }
  }
  return null;
}

/**
 * Returns what a link to an internal item should display for this viewer:
 * the live title, "Unavailable item", or null when the href isn't an item link.
 */
export function resolveInternalHref(
  href: string,
  index: AccessibleTitleIndex,
): InternalLinkResolution | null {
  const item = matchInternalHref(href);
  if (!item) {
    return null;
  }
  const title = index[item.indexKey].get(item.key);
  return title ? { accessible: true, label: title } : UNAVAILABLE;
}

/**
 * Share pages resolve internal links only from the share bundle: its pages, snippets and boards
 * map to their /s/:token/... routes; anything else (notes, private items, the topic) is unavailable.
 */
export function resolveSharedHref(href: string, view: SharedView, token: string): InternalLinkResolution | null {
  const item = matchInternalHref(href);
  if (!item) {
    return null;
  }
  if (view.kind === 'topic' && (item.kind === 'page' || item.kind === 'snippet' || item.kind === 'board')) {
    const list = { page: view.pages, snippet: view.snippets, board: view.boards }[item.kind];
    const hit = list.find((entry) => entry.id === item.id);
    if (hit) {
      return { accessible: true, label: hit.title, to: `/s/${encodeURIComponent(token)}/${item.kind}s/${hit.id}` };
    }
  }
  return UNAVAILABLE;
}

// Link text with escapes and one level of nested brackets, e.g. "a [b] c".
const LINK_TEXT = String.raw`((?:[^\[\]\\]|\\.|\[(?:[^\[\]\\]|\\.)*\])*)`;
const LINK_TITLE = String.raw`(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?`;
const INLINE_LINK = new RegExp(
  String.raw`(?<!!)\[${LINK_TEXT}\]\(\s*(<[^>]*>|[^\s)]+)${LINK_TITLE}\s*\)`,
  'g',
);
const DEFINITION = new RegExp(String.raw`^ {0,3}\[([^\]]+)\]:[ \t]*(<[^>]*>|\S+)${LINK_TITLE}[ \t]*$`, 'gm');
const REFERENCE_LINK = new RegExp(String.raw`(?<!!)\[${LINK_TEXT}\](?:\[([^\]]*)\])?`, 'g');

function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

function unwrapHref(href: string): string {
  return href.startsWith('<') && href.endsWith('>') ? href.slice(1, -1) : href;
}

/**
 * Rewrites Markdown so every internal item link (inline or reference-style) reads as the
 * text the renderer would show this viewer, and drops the definitions of such links.
 * Search matches on this, so a hidden title in link text or a link title can't be confirmed.
 */
export function resolveLinkTextForSearch(
  markdown: string,
  resolve: (href: string) => InternalLinkResolution | null,
): string {
  const definitions = new Map<string, string>();
  for (const match of markdown.matchAll(DEFINITION)) {
    definitions.set(normalizeLabel(match[1]), unwrapHref(match[2]));
  }

  const resolveReference = (label: string): string | null => {
    const href = definitions.get(normalizeLabel(label));
    return href === undefined ? null : resolve(href)?.label ?? null;
  };

  return markdown
    .replace(DEFINITION, (whole, label: string) => (resolveReference(label) === null ? whole : ''))
    .replace(INLINE_LINK, (whole, _text: string, href: string) => resolve(unwrapHref(href))?.label ?? whole)
    .replace(REFERENCE_LINK, (whole, text: string, ref: string | undefined) =>
      resolveReference(ref ? ref : text) ?? whole,
    );
}

/** Item ids in a share bundle; internal links to anything else are hidden. */
export interface SharedKeep {
  pages: ReadonlySet<string>;
  snippets: ReadonlySet<string>;
  boards: ReadonlySet<string>;
}

/** Replaces a whole shared field when its links can't be rewritten safely (fail closed). */
export const SHARED_CONTENT_UNAVAILABLE = "This content can't be shown.";

// Mirrored in SQL by public.share_sanitize_md (supabase/migrations/*_share_sanitize.sql): keep in step.
const SHARE_TITLE = String.raw`(?:\s+("[^"]*"|'[^']*'|\([^)]*\)))?`;
const SHARE_INLINE = new RegExp(String.raw`(?<!!)\[${LINK_TEXT}\]\(\s*(<[^>]*>|[^\s)]+)${SHARE_TITLE}\s*\)`, 'g');
const SHARE_REFERENCE = new RegExp(String.raw`(?<!!)\[${LINK_TEXT}\](?:\[([^\]]*)\])?(?!\()`, 'g');
// What the rewrite emits; anything internal left after removing these was missed.
const SHARE_CANONICAL = /\[(?:link|Unavailable item|snippet|whiteboard)\]\(\/(?:topics|notes|snippets|boards)\/[^\s)]*(?: "(?:embed|link)")?\)/g;
const SHARE_MISSED_DESTINATION = /(?:\]\(\s*<?|\]:[ \t]*<?)\/(?:topics|notes|snippets|boards)\//;
const SHARE_MISSED_FULL_REFERENCE = /\]\[(?:link|Unavailable item)\]\(/;

const SHARE_PLACEHOLDER: Record<ItemKind, string> = {
  topic: '/topics/unavailable',
  page: '/topics/unavailable/unavailable',
  note: '/notes/unavailable',
  snippet: '/snippets/unavailable',
  board: '/boards/unavailable',
};

/** The payload form of one internal link, or null when the href isn't an item link. */
function sharedLink(href: string, title: string | null, text: string, keep: SharedKeep): string | null {
  const item = matchInternalHref(href);
  if (!item) {
    return null;
  }
  const kept =
    (item.kind === 'page' && keep.pages.has(item.id)) ||
    (item.kind === 'snippet' && keep.snippets.has(item.id)) ||
    (item.kind === 'board' && keep.boards.has(item.id));
  const path = !kept
    ? SHARE_PLACEHOLDER[item.kind]
    : item.kind === 'page'
      ? `/topics/shared/${item.id}`
      : `/${item.kind}s/${item.id}`;
  const block = readItemBlock(href, title, text);
  return block ? `[${text}](${path} "${block.mode}")` : `[${kept ? 'link' : UNAVAILABLE_ITEM_LABEL}](${path})`;
}

/**
 * Share payloads carry only what the share page shows. The renderer never shows an internal
 * link's own text or title (it shows the live title or "Unavailable item"), so every internal
 * link is rewritten: items in the bundle to `[link](path)`, anything else to "Unavailable item"
 * with a placeholder path (no hidden ids). Embed blocks keep their fixed word and mode.
 * Definitions of internal links are dropped. If any internal link survives the rewrite
 * (e.g. deeper bracket nesting than the patterns know), the whole field is replaced.
 * Known gap (accepted): link syntax inside code spans and code blocks is rewritten too.
 */
export function sanitizeSharedMarkdown(markdown: string, keep: SharedKeep): string {
  const definitions = new Map<string, string>();
  for (const match of markdown.matchAll(DEFINITION)) {
    const label = normalizeLabel(match[1]);
    if (!definitions.has(label)) definitions.set(label, unwrapHref(match[2]));
  }
  const internalLabels = [...definitions].filter(([, href]) => matchInternalHref(href)).map(([label]) => label);

  const out = markdown
    .replace(DEFINITION, (whole, _label: string, href: string) => (matchInternalHref(unwrapHref(href)) ? '' : whole))
    .replace(SHARE_INLINE, (whole, text: string, href: string, title: string | undefined) =>
      sharedLink(unwrapHref(href), title ? title.slice(1, -1) : null, text, keep) ?? whole,
    )
    .replace(SHARE_REFERENCE, (whole, text: string, ref: string | undefined) => {
      const href = definitions.get(normalizeLabel(ref ? ref : text));
      return href === undefined ? whole : sharedLink(href, null, text, keep) ?? whole;
    });

  const rest = out.replace(SHARE_CANONICAL, '');
  const restLower = rest.toLowerCase();
  const missed =
    SHARE_MISSED_DESTINATION.test(rest) ||
    SHARE_MISSED_FULL_REFERENCE.test(out) ||
    internalLabels.some((label) => restLower.includes(`[${label}]`));
  return missed ? SHARED_CONTENT_UNAVAILABLE : out;
}
