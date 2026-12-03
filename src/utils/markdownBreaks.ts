import type { Nodes, Parent } from 'mdast';

const BR = /^<br\s*\/?\s*>$/i;
const BLOCK_PARENTS = new Set(['root', 'blockquote', 'listItem', 'footnoteDefinition']);

/**
 * Turns `<br>` / `<br />` HTML nodes into Markdown line breaks (mdast `break`), so stored HTML breaks
 * render as breaks without enabling raw HTML, and the editor writes them back as backslash-newline.
 * With `tables: false`, table cells keep their `<br>`: a GFM row is one line and can't hold a backslash break.
 */
export function brToBreak(tree: Nodes, { tables = true } = {}): void {
  if (!('children' in tree) || (!tables && tree.type === 'tableCell')) {
    return;
  }
  const parent = tree as Parent;
  // A `<br />` on its own line (the editor's empty-line placeholder) is a block: it becomes an empty-looking paragraph.
  const lineBreak = BLOCK_PARENTS.has(parent.type) ? { type: 'paragraph', children: [{ type: 'break' }] } : { type: 'break' };
  parent.children = parent.children.map((child) =>
    child.type === 'html' && BR.test(child.value.trim()) ? (lineBreak as Parent['children'][number]) : child,
  );
  parent.children.forEach((child) => brToBreak(child, { tables }));
}

/** remark plugin form of `brToBreak`, for rendering. */
export const remarkBrToBreak = () => (tree: Nodes) => brToBreak(tree);
