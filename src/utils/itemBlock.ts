/**
 * Snippet/board blocks in Markdown: a paragraph holding only one internal link whose title is
 * the mode, e.g. `[snippet](/snippets/<id> "embed")` or `[whiteboard](/boards/<id> "link")`.
 * The link text is a fixed word, never the item's title, so page content never stores a hidden title.
 */
export type ItemBlockKind = 'snippet' | 'whiteboard';
export type ItemBlockMode = 'embed' | 'link';

export interface ItemBlock {
  kind: ItemBlockKind;
  id: string;
  mode: ItemBlockMode;
}

const PATHS: Record<ItemBlockKind, string> = { snippet: '/snippets/', whiteboard: '/boards/' };
const HREF = /^\/(snippets|boards)\/([\w-]+)$/;

export function itemBlockHref(block: Pick<ItemBlock, 'kind' | 'id'>): string {
  return `${PATHS[block.kind]}${block.id}`;
}

/** The block a paragraph's single link describes, or null for any other link. */
export function readItemBlock(href: string, title: string | null | undefined, text: string): ItemBlock | null {
  if (title !== 'embed' && title !== 'link') {
    return null;
  }
  const match = HREF.exec(href);
  if (!match) {
    return null;
  }
  const kind: ItemBlockKind = match[1] === 'snippets' ? 'snippet' : 'whiteboard';
  return text === kind ? { kind, id: match[2], mode: title } : null;
}

export function formatItemBlock(block: ItemBlock): string {
  return `[${block.kind}](${itemBlockHref(block)} "${block.mode}")`;
}
