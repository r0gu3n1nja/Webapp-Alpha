import type { Page } from '../types/models';

const READ_CHARS = 4000;
const EXCERPT_CHARS = 140;

/** Order matters: whole blocks go first, then inline markup. An open block or link may end at the cut. */
function markdownToText(markdown: string): string {
  const inline = markdown
    .replace(/^\s*#[ \t][^\n]*/, '') // the leading heading repeats the title
    .replace(/^[ \t]*(?:>[ \t]?)+/gm, '')
    .replace(/^[ \t]*(`{3,}|~{3,})[^\n]*(?:\n[\s\S]*?(?:^[ \t]*\1[`~]*[ \t]*$|$(?![\s\S]))|$)/gm, '')
    .replace(/^[ \t]*\[(?:snippet|whiteboard)\]\(\/(?:snippets|boards)\/[\w-]+ "(?:embed|link)"\)[ \t]*$/gm, '')
    .replace(/^[ \t]*\|.*$/gm, '')
    .replace(/^[ \t]*\[[^\]\n]+\]:.*$/gm, '') // link definitions
    .replace(/^[ \t]*[-*_=](?:[ \t]*[-*_=]){2,}[ \t]*$/gm, '') // rules and heading underlines
    .replace(/^[ \t]*(?:#{1,6}|(?:[-*+]|\d+[.)])(?:[ \t]+\[[ xX]\])?)[ \t]+/gm, '');
  return inlineMarkdownToText(inline);
}

/** Inline markup only. Meant for short text: the link patterns are slow on megabytes. */
export function inlineMarkdownToText(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\](?:\((?:[^()]|\([^()]*\))*(?:\)|$)|\[[^\]]*\])?/g, '')
    .replace(/\[([^\]]*)\](?:\((?:[^()]|\([^()]*\))*(?:\)|$)|\[[^\]]*\])/g, '$1')
    .replace(/<!--[\s\S]*?(?:-->|$)|<\/?[a-z][^>]*>/gi, ' ')
    .replace(/\\([!-/:-@[-`{-~])|`+|~~|(?<!\s)\*+|\*+(?!\s)|(?<!\w)_+|_+(?!\w)/g, '$1');
}

/** The first words of a document as plain text. An HTML document's contentMd is plain text already. */
export function documentExcerpt({ contentMd, format }: Pick<Page, 'contentMd' | 'format'>): string {
  const start = contentMd.slice(0, READ_CHARS);
  const text = (format === 'html' ? start : markdownToText(start)).replace(/\s+/g, ' ').trim();
  if (text.length <= EXCERPT_CHARS) {
    return text;
  }
  const wordEnd = text.lastIndexOf(' ', EXCERPT_CHARS);
  // The last class also drops half of an emoji when one long word had to be cut.
  return `${text.slice(0, wordEnd > 0 ? wordEnd : EXCERPT_CHARS).replace(/[\s,;:.\uD800-\uDBFF]+$/, '')}…`;
}
