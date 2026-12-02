import { gfmTableToMarkdown } from 'mdast-util-gfm-table';
import type { Options } from 'remark-stringify';

type Handler = NonNullable<NonNullable<Options['handlers']>['table']>;

const compactTable = gfmTableToMarkdown({ tablePipeAlign: false }).handlers?.table as Handler;

/** Compact tables with a three-dash delimiter row (`| --- | :---: |`), the style the seed pages use. */
const table: Handler = (node, parent, state, info) => {
  const lines = compactTable(node, parent, state, info).split('\n');
  lines[1] = lines[1].replace(/-+/g, '---');
  return lines.join('\n');
};

/** How the editor writes Markdown, chosen so existing pages come back byte for byte. */
export const markdownStyle: Options = {
  bullet: '-',
  emphasis: '*',
  strong: '*',
  fence: '`',
  rule: '-',
  listItemIndent: 'one',
  handlers: { table },
};
