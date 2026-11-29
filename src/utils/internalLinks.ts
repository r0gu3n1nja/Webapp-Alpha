import { UNAVAILABLE_ITEM_LABEL } from './unavailableItem';

export interface InternalLinkResolution {
  accessible: boolean;
  label: string;
}

/** Titles the current viewer may see, keyed by id (pages by `topicId/pageId`). */
export interface AccessibleTitleIndex {
  topics: Map<string, string>;
  pages: Map<string, string>;
  notes: Map<string, string>;
  snippets: Map<string, string>;
  whiteboards: Map<string, string>;
}

const INTERNAL_PATHS: ReadonlyArray<{
  pattern: RegExp;
  lookup: (index: AccessibleTitleIndex, match: RegExpExecArray) => string | undefined;
}> = [
  { pattern: /^\/boards\/([^/?#]+)$/, lookup: (index, m) => index.whiteboards.get(m[1]) },
  { pattern: /^\/topics\/([^/?#]+)\/([^/?#]+)$/, lookup: (index, m) => index.pages.get(`${m[1]}/${m[2]}`) },
  { pattern: /^\/topics\/([^/?#]+)$/, lookup: (index, m) => index.topics.get(m[1]) },
  { pattern: /^\/notes\/([^/?#]+)$/, lookup: (index, m) => index.notes.get(m[1]) },
  { pattern: /^\/snippets\/([^/?#]+)$/, lookup: (index, m) => index.snippets.get(m[1]) },
];

/**
 * Returns what a link to an internal item should display for this viewer:
 * the live title, "Unavailable item", or null when the href isn't an item link.
 */
export function resolveInternalHref(
  href: string,
  index: AccessibleTitleIndex,
): InternalLinkResolution | null {
  const trimmed = href.trim();
  if (!trimmed.startsWith('/')) {
    return null;
  }
  const cleanPath = trimmed.split(/[?#]/)[0];
  for (const { pattern, lookup } of INTERNAL_PATHS) {
    const match = pattern.exec(cleanPath);
    if (match) {
      const title = lookup(index, match);
      return title
        ? { accessible: true, label: title }
        : { accessible: false, label: UNAVAILABLE_ITEM_LABEL };
    }
  }
  return null;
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
