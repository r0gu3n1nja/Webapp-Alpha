import { HTML_MAX_BYTES, SEARCH_TEXT_MAX_CHARS } from '../data/htmlDocuments';
import { readMediaSrc } from '../data/media';
import type { PageFormat } from '../types/models';
import { inlineMarkdownToText } from './documentExcerpt';

// Reads a file for upload. An HTML file is untrusted: DOMParser runs and loads nothing, and only text
// and attribute values are taken from it. Files hold data: URLs of megabytes, so nothing here may
// match a long run with a backtracking pattern.

const MARKDOWN_MAX_BYTES = 1024 * 1024;
export const TITLE_MAX_CHARS = 200;

export interface DocumentFile {
  fileName: string;
  format: PageFormat;
  /** The file exactly as it is, byte order mark and line ends included. */
  source: string;
  title: string;
  /** The visible text of an HTML file; empty for Markdown, which is searched as it is. */
  searchText: string;
  warnings: string[];
}

/** Throws an Error with a message for the Owner when the file can't be used. */
export async function readDocumentFile(file: File, accept: 'any' | 'html'): Promise<DocumentFile> {
  const extension = /\.(md|markdown|html?)$/i.exec(file.name)?.[1].toLowerCase();
  const format: PageFormat = extension?.startsWith('h') ? 'html' : 'markdown';
  if (accept === 'html' && format !== 'html') {
    throw new Error('Only an HTML file can replace this one.');
  }
  if (!extension) {
    throw new Error('Only Markdown or HTML files can be added.');
  }
  if (file.size > (format === 'html' ? HTML_MAX_BYTES : MARKDOWN_MAX_BYTES)) {
    throw new Error('This file is too large. Markdown files can be up to 1 MB and HTML files up to 5 MB.');
  }

  const bytes = await file.arrayBuffer().catch(() => {
    throw new Error("This file couldn't be read. Try again.");
  });
  let source: string;
  try {
    source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error("This file isn't valid UTF-8 text. Save it as UTF-8 and try again.");
  }
  if (source.includes('\0')) {
    throw new Error("This file contains a null character, so it can't be added as text.");
  }

  const text = source.replace(/^\uFEFF/, '');
  const { title, ...rest } = format === 'html' ? readHtml(text) : readMarkdown(text);
  return {
    fileName: file.name,
    format,
    source,
    title: cutTitle(title) || cutTitle(file.name.replace(/\.[^.]*$/, '')),
    ...rest,
  };
}

function cutTitle(title: string): string {
  const text = title.replace(/\s+/g, ' ').trim();
  if (text.length <= TITLE_MAX_CHARS) {
    return text;
  }
  let end = 0;
  // Whole visible characters: a family emoji is several code points.
  for (const { index, segment } of new Intl.Segmenter().segment(text.slice(0, 2 * TITLE_MAX_CHARS))) {
    if (index + segment.length > TITLE_MAX_CHARS) break;
    end = index + segment.length;
  }
  return text.slice(0, end).trimEnd();
}

type Contents = Pick<DocumentFile, 'title' | 'searchText' | 'warnings'>;

/* ---------- Markdown ---------- */

function readMarkdown(text: string): Contents {
  const lines = proseLines(text);
  let title = '';
  for (const line of lines) {
    if (/^ {0,3}#[ \t]/.test(line) && (title = headingText(line))) break;
  }
  return {
    title,
    searchText: '',
    warnings: hasLocalImage(lines) ? ["This file points to images on your computer. Those images won't show."] : [],
  };
}

/** The lines with front matter and code blocks left blank. */
function proseLines(text: string): string[] {
  const lines = text.split(/\r\n|\n|\r/);
  let start = 0;
  if (/^---[ \t]*$/.test(lines[0])) {
    const end = lines.findIndex((line, i) => i > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(line));
    start = end + 1; // 0 when it never closes: then it is a rule, not front matter
  }

  let fence = '';
  let inList = false;
  let afterBlank = true;
  return lines.map((line, i) => {
    if (i < start) return '';
    const [, prefix, run = '', info = ''] = /^((?:[ \t]*(?:>|[-*+][ \t]|\d{1,9}[.)][ \t]))*[ \t]*)(`{3,}|~{3,})?([\s\S]*)$/.exec(line) ?? [];
    if (fence) {
      if (run[0] === fence[0] && run.length >= fence.length && !info.trim()) fence = '';
      return '';
    }
    if (run && !(run[0] === '`' && info.includes('`'))) {
      fence = run;
      afterBlank = true;
      return '';
    }
    if (!line.trim()) {
      afterBlank = true;
      return '';
    }
    // Indented code, unless the indent only continues a list item.
    const indented = /^(?: {4}| {0,3}\t)/.test(line);
    if (indented && afterBlank && !inList) return '';
    if (!indented) inList = /[-*+.)]/.test(prefix) || (inList && (!afterBlank || line.startsWith(' ')));
    afterBlank = false;
    return line;
  });
}

function headingText(line: string): string {
  const heading = line.slice(0, 2000).replace(/^ {0,3}#[ \t]+/, '').replace(/(?:^|[ \t])#+[ \t]*$/, '');
  // Code keeps its characters (`<iframe>`), so it steps aside while the markup goes.
  const code: string[] = [];
  const marked = heading.replace(/(?<![`\\])(`+)(?!`)(.*?[^`])\1(?!`)/g, (_all, _ticks, inner: string) => `\uE000${code.push(inner.trim()) - 1}\uE000`);
  return inlineMarkdownToText(marked).replace(/\uE000(\d+)\uE000/g, (_all, n) => code[Number(n)] ?? '').trim();
}

const isLocalImage = (target: string) =>
  target !== '' && !/^(?:https?|data):/i.test(target) && !readMediaSrc(target);

/** The link target at the start of `text`; only its first characters matter. */
function linkTarget(text: string): string {
  const start = text.slice(0, 300).trimStart();
  return start.startsWith('<') ? start.slice(1).split('>', 1)[0] : start.split(/[\s)]/, 1)[0];
}

const refLabel = (label: string) => label.replace(/\s+/g, ' ').trim().toLowerCase();

function hasLocalImage(lines: string[]): boolean {
  const references = new Map<string, string>();
  for (const line of lines) {
    const definition = /^[ \t>]*\[([^\]]{1,999})\]:/.exec(line);
    if (definition) {
      const label = refLabel(definition[1]);
      if (!references.has(label)) references.set(label, linkTarget(line.slice(definition[0].length)));
    }
  }

  return lines.join('\n').split(/\n\n+/).some((paragraph) => {
    if (!paragraph.includes('![')) return false;
    const text = withoutCodeSpans(paragraph);
    const open: { image: boolean; from: number }[] = [];
    for (const { 0: token, index } of text.matchAll(/\\[\s\S]|!?\[|\]/g)) {
      if (token.endsWith('[') && token[0] !== '\\') {
        open.push({ image: token === '![', from: index + token.length });
      } else if (token === ']') {
        const start = open.pop();
        if (!start?.image) continue;
        const next = text[index + 1];
        let target: string;
        if (next === '(') {
          target = linkTarget(text.slice(index + 2, index + 302));
        } else {
          const full = next === '[' ? /^\[([^\]]+)\]/.exec(text.slice(index + 1, index + 1002))?.[1] : undefined;
          target = references.get(refLabel(full ?? text.slice(start.from, Math.min(index, start.from + 999)))) ?? '';
        }
        if (isLocalImage(target)) return true;
      }
    }
    return false;
  });
}

function withoutCodeSpans(text: string): string {
  const runs = [...text.matchAll(/`+/g)];
  const last = new Map(runs.map((run, i) => [run[0].length, i])); // so a run that never closes costs no search
  let out = '';
  let from = 0;
  for (let i = 0; i < runs.length; i += 1) {
    const { 0: ticks, index } = runs[i];
    if (last.get(ticks.length)! <= i || text[index - 1] === '\\') continue;
    let close = i + 1;
    while (runs[close][0].length !== ticks.length) close += 1;
    out += text.slice(from, index);
    from = runs[close].index + ticks.length;
    i = close;
  }
  return out + text.slice(from);
}

/* ---------- HTML ---------- */

type Kind = 'scripts' | 'styles' | 'images' | 'fonts';
const KINDS: Kind[] = ['scripts', 'styles', 'images', 'fonts'];

/** Every other element separates words. */
const INLINE = new Set(
  'a abbr acronym b bdi bdo big cite code data del dfn em font i ins kbd label mark nobr q s samp small span strike strong sub sup time tt u var wbr'.split(' '),
);
/** Elements whose text is not shown on the page. */
const NOT_SHOWN = new Set('head title script style template noscript iframe noframes video audio'.split(' '));

function readHtml(text: string): Contents {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const found = new Set<Kind>();
  const parts: string[] = [];
  let length = 0;
  let endsWithSpace = true;
  const add = (piece: string) => {
    const next = endsWithSpace ? piece.trimStart() : piece;
    if (next && length <= 2 * SEARCH_TEXT_MAX_CHARS) { // the store cuts to the limit, counting an emoji as one
      parts.push(next);
      length += next.length;
      endsWithSpace = next.endsWith(' ');
    }
  };
  const separate = (node: Node) => {
    if (!hiddenBy && !INLINE.has((node as Element).localName)) add(' ');
  };

  // A loop, not recursion: deep nesting must not overflow the stack.
  let hiddenBy: Node | null = null;
  let node: Node | null = doc.documentElement;
  while (node) {
    let child: Node | null = null;
    if (node.nodeType === Node.TEXT_NODE) {
      if (!hiddenBy) add((node as Text).data.replace(/\s+/g, ' '));
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const element = node as Element;
      separate(element);
      findExternal(element, found);
      if (!hiddenBy && (NOT_SHOWN.has(element.localName) || element.hasAttribute('hidden'))) hiddenBy = element;
      child = element.localName === 'noscript' ? null : element.firstChild; // scripts run in the viewer
      if (!child && hiddenBy === element) hiddenBy = null;
    }
    if (child) {
      node = child;
      continue;
    }
    while (node && !node.nextSibling) {
      node = node.parentNode;
      if (node && node === hiddenBy) hiddenBy = null;
      if (node) separate(node);
    }
    node = node?.nextSibling ?? null;
  }

  const kinds = KINDS.filter((kind) => found.has(kind));
  return {
    title: doc.title,
    searchText: parts.join('').trimEnd(),
    warnings: kinds.length
      ? [`This file loads ${new Intl.ListFormat('en-GB').format(kinds)} from elsewhere. Those parts won't show.`]
      : [],
  };
}

/** Anything but a data: or about: URL, a place in the same file, or nothing. Only the first characters matter. */
function isExternal(url: string | null): boolean {
  return !/^(?:$|#|data:|about:)/i.test((url ?? '').trimStart().slice(0, 6));
}

function findExternal(element: Element, found: Set<Kind>): void {
  const check = (kind: Kind, ...attributes: string[]) => {
    if (attributes.some((name) => isExternal(element.getAttribute(name)))) found.add(kind);
  };

  switch (element.localName) {
    case 'script':
      check('scripts', 'src', 'href', 'xlink:href');
      break;
    case 'link': {
      const kind = linkKind(element);
      if (kind) check(kind, 'href');
      break;
    }
    case 'img':
    case 'source':
      check('images', 'src');
      if (hasExternalCandidate(element.getAttribute('srcset') ?? '')) found.add('images');
      break;
    case 'input':
      if (element.getAttribute('type')?.toLowerCase() === 'image') check('images', 'src');
      break;
    case 'video':
    case 'audio':
    case 'track':
    case 'embed':
    case 'iframe':
    case 'frame':
      check('images', 'src', 'poster');
      break;
    case 'object':
      check('images', 'data');
      break;
    case 'image':
    case 'feImage':
    case 'use':
      check('images', 'href', 'xlink:href');
      break;
    case 'style':
      findExternalCss(element.textContent ?? '', found);
      break;
  }
  const style = element.getAttribute('style');
  if (style) findExternalCss(style, found);
}

/** What a <link> loads; null for links that load nothing (canonical, preconnect and the like). */
function linkKind(link: Element): Kind | null {
  const rel = (link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);
  if (rel.includes('stylesheet')) return 'styles';
  if (rel.includes('modulepreload')) return 'scripts';
  if (rel.some((word) => word.endsWith('icon') || word.startsWith('apple-touch-'))) return 'images';
  if (rel.includes('preload') || rel.includes('prefetch')) {
    const as = link.getAttribute('as')?.toLowerCase();
    return as === 'style' ? 'styles' : as === 'font' ? 'fonts' : as === 'image' ? 'images' : 'scripts';
  }
  return null;
}

/** srcset: `<url> <size>, <url> <size>`. A data: URL has commas of its own, so splitting at commas is wrong. */
function hasExternalCandidate(srcset: string): boolean {
  const space = /\s/g;
  let i = 0;
  while (i < srcset.length) {
    if (/[\s,]/.test(srcset[i])) {
      i += 1;
      continue;
    }
    if (isExternal(srcset.slice(i, i + 6))) return true;
    space.lastIndex = i;
    const end = space.exec(srcset);
    if (!end) return false;
    i = srcset[end.index - 1] === ',' ? end.index : srcset.indexOf(',', end.index);
    if (i < 0) return false;
  }
  return false;
}

/** url(...) and @import in CSS, outside comments and strings. Jumps over long values instead of matching them. */
function findExternalCss(css: string, found: Set<Kind>): void {
  const token = /\/\*|["'}]|url\(|@import|@font-face|@namespace/gi;
  const jumpTo = (text: string) => {
    const at = css.indexOf(text, token.lastIndex);
    token.lastIndex = at < 0 ? css.length : at + text.length;
  };
  const skipString = (quote: string) => {
    const end = /\\[\s\S]|["'\n]/g;
    end.lastIndex = token.lastIndex;
    let hit = end.exec(css);
    while (hit && hit[0] !== quote && hit[0] !== '\n') hit = end.exec(css);
    token.lastIndex = hit ? end.lastIndex : css.length;
  };
  const skipSpace = () => {
    while (/\s/.test(css[token.lastIndex] ?? '')) token.lastIndex += 1;
  };

  let fontFace = false;
  let imported = false;
  for (let match = token.exec(css); match; match = token.exec(css)) {
    const name = match[0].toLowerCase();
    const wasImported: boolean = imported;
    imported = false;
    if (name === '/*') {
      jumpTo('*/');
      imported = wasImported;
    } else if (name === '}') {
      fontFace = false;
    } else if (name === '@font-face') {
      fontFace = true;
    } else if (name === '@namespace') {
      jumpTo(';'); // names a format, loads nothing
    } else if (name === '@import') {
      imported = true;
    } else {
      const isUrl = name === 'url(';
      if (isUrl) skipSpace();
      const quoted = isUrl && /["']/.test(css[token.lastIndex] ?? '');
      const quote = isUrl ? css[token.lastIndex] : name;
      if (quoted) token.lastIndex += 1;
      const value = css.slice(token.lastIndex, token.lastIndex + 300).split(isUrl && !quoted ? ')' : quote, 1)[0];
      if ((isUrl || wasImported) && isExternal(value)) {
        found.add(wasImported ? 'styles' : fontFace ? 'fonts' : 'images');
      }
      if (quoted || !isUrl) skipString(quote);
      if (isUrl) jumpTo(')');
    }
  }
}
