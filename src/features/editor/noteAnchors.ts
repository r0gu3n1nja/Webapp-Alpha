import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import type { NoteAnchor } from '../../types/models';

/** Characters of context kept on each side of a quote (the database allows up to 64). */
export const ANCHOR_CONTEXT = 32;

/**
 * A page's text as the editor shows it, without Markdown syntax: text nodes in order, blocks and
 * hard breaks separated by "\n", embeds and images contributing nothing. `positions[i]` is the
 * document position of `text[i]`; it only grows, so text offsets and positions convert both ways.
 */
export interface DocText {
  text: string;
  positions: number[];
}

export function docText(doc: ProseNode): DocText {
  let text = '';
  const positions: number[] = [];
  const separate = (pos: number) => {
    if (text && !text.endsWith('\n')) {
      text += '\n';
      positions.push(pos);
    }
  };
  doc.descendants((node, pos) => {
    if (node.isText) {
      const value = node.text ?? '';
      // ProseMirror positions count UTF-16 units, like JS strings.
      for (let i = 0; i < value.length; i++) positions.push(pos + i);
      text += value;
      return false;
    }
    if (node.isBlock || node.type.name === 'hardbreak' || node.type.name === 'hard_break') separate(pos);
    return true;
  });
  return { text, positions };
}

/** First text offset whose position is >= pos. */
function offsetAt({ positions }: DocText, pos: number): number {
  let low = 0;
  let high = positions.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (positions[mid] < pos) low = mid + 1;
    else high = mid;
  }
  return low;
}

const isLowSurrogate = (text: string, i: number) => /[\uDC00-\uDFFF]/.test(text.charAt(i));

/** `count` UTF-16 units before `end`, never starting inside a surrogate pair. */
function before(text: string, end: number, count: number): string {
  let start = Math.max(0, end - count);
  if (start > 0 && isLowSurrogate(text, start)) start++;
  return text.slice(start, end);
}

/** `count` UTF-16 units after `start`, never ending inside a surrogate pair. */
function after(text: string, start: number, count: number): string {
  let end = Math.min(text.length, start + count);
  if (end < text.length && isLowSurrogate(text, end)) end--;
  return text.slice(start, end);
}

/**
 * The anchor for the document range from..to: the selected text without surrounding whitespace,
 * plus up to ANCHOR_CONTEXT characters on each side. Null when the range holds no text.
 * Length limits are the caller's to check (isNoteAnchor).
 */
export function captureAnchor(dt: DocText, from: number, to: number): NoteAnchor | null {
  let start = offsetAt(dt, from);
  let end = offsetAt(dt, to);
  while (start < end && /\s/.test(dt.text[start])) start++;
  while (end > start && /\s/.test(dt.text[end - 1])) end--;
  if (start === end) return null;
  return {
    quote: dt.text.slice(start, end),
    prefix: before(dt.text, start, ANCHOR_CONTEXT),
    suffix: after(dt.text, end, ANCHOR_CONTEXT),
  };
}

function commonSuffixLength(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

function commonPrefixLength(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

/**
 * Where the anchor's quote is now, as a document range, or null when the exact quote is gone.
 * Only the quote has to match; with several matches, the one whose surrounding text agrees with
 * the stored prefix/suffix on the most characters wins, and a tie goes to the first.
 */
export function findAnchor(dt: DocText, anchor: NoteAnchor): { from: number; to: number } | null {
  const { text } = dt;
  let best = -1;
  let bestScore = -1;
  for (let i = text.indexOf(anchor.quote); i !== -1; i = text.indexOf(anchor.quote, i + 1)) {
    const end = i + anchor.quote.length;
    const score =
      commonSuffixLength(before(text, i, anchor.prefix.length), anchor.prefix) +
      commonPrefixLength(after(text, end, anchor.suffix.length), anchor.suffix);
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  if (best === -1) return null;
  return { from: dt.positions[best], to: dt.positions[best + anchor.quote.length - 1] + 1 };
}
