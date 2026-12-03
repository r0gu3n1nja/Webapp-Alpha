// @vitest-environment jsdom
import { editorViewCtx, parserCtx } from '@milkdown/kit/core';
import type { Editor } from '@milkdown/kit/core';
import { getMarkdown } from '@milkdown/kit/utils';
import { describe, expect, it } from 'vitest';
import { isNoteAnchor } from '../../data/noteSnippetMutations';
import { createSeedData } from '../../data/seed';
import { createEditor } from './milkdownSetup';
import { ANCHOR_CONTEXT, captureAnchor, docText, findAnchor } from './noteAnchors';
import type { DocText } from './noteAnchors';

/** Plain text where position = offset + 1 (as if inside one paragraph). */
function plain(text: string): DocText {
  return { text, positions: Array.from({ length: text.length }, (_, i) => i + 1) };
}

/** Captures the first (or nth) occurrence of `quote` in `text`, as a selection would. */
function capture(dt: DocText, quote: string, nth = 0) {
  let at = -1;
  for (let k = 0; k <= nth; k++) at = dt.text.indexOf(quote, at + 1);
  return captureAnchor(dt, dt.positions[at], dt.positions[at + quote.length - 1] + 1)!;
}

const quoted = (dt: DocText, range: { from: number; to: number } | null) =>
  range ? dt.text.slice(dt.positions.indexOf(range.from), dt.positions.indexOf(range.to - 1) + 1) : null;

describe('captureAnchor', () => {
  it('keeps the exact quote and up to 32 characters of context', () => {
    const dt = plain(`${'a'.repeat(40)} the quote ${'b'.repeat(40)}`);
    const anchor = capture(dt, 'the quote');
    expect(anchor).toEqual({ quote: 'the quote', prefix: `${'a'.repeat(31)} `, suffix: ` ${'b'.repeat(31)}` });
    expect(isNoteAnchor(anchor)).toBe(true);
  });

  it('trims whitespace around the selection and refuses a selection of only whitespace', () => {
    const dt = plain('one   two');
    expect(captureAnchor(dt, 4, 10)).toEqual({ quote: 'two', prefix: 'one   ', suffix: '' });
    expect(captureAnchor(dt, 4, 7)).toBeNull();
    expect(captureAnchor(dt, 5, 5)).toBeNull();
  });

  it('works at the very start and end of the page', () => {
    const dt = plain('start middle end');
    expect(capture(dt, 'start')).toEqual({ quote: 'start', prefix: '', suffix: ' middle end' });
    expect(capture(dt, 'end')).toEqual({ quote: 'end', prefix: 'start middle ', suffix: '' });
  });

  it('never cuts a surrogate pair in the context', () => {
    const dt = plain(`${'😀'.repeat(20)}Q${'😀'.repeat(20)}`);
    const anchor = capture(dt, 'Q');
    expect(anchor.prefix).toBe('😀'.repeat(16));
    expect(anchor.suffix).toBe('😀'.repeat(16));
    expect(anchor.prefix.length).toBeLessThanOrEqual(ANCHOR_CONTEXT);
  });
});

describe('findAnchor', () => {
  it('finds a single match and returns null when the quote is gone', () => {
    const dt = plain('alpha beta gamma');
    const anchor = capture(dt, 'beta');
    expect(quoted(dt, findAnchor(dt, anchor))).toBe('beta');
    expect(findAnchor(plain('alpha BETA gamma'), anchor)).toBeNull();
    expect(findAnchor(plain('alpha bet gamma'), anchor)).toBeNull();
  });

  it('only needs the quote: edited context keeps the note anchored', () => {
    const anchor = capture(plain('before the quote after'), 'the quote');
    const edited = plain('totally different the quote text');
    expect(quoted(edited, findAnchor(edited, anchor))).toBe('the quote');
  });

  it('picks the duplicate whose prefix matches', () => {
    const dt = plain('red apple. green apple. blue apple.');
    const anchor = capture(dt, 'apple', 1);
    expect(findAnchor(dt, anchor)?.from).toBe(dt.positions[dt.text.indexOf('apple', 10)]);
  });

  it('picks the duplicate whose suffix matches', () => {
    const dt = plain('x apple one; x apple two; x apple three');
    const anchor = capture(dt, 'apple', 2);
    expect(findAnchor(dt, anchor)?.from).toBe(dt.positions[dt.text.lastIndexOf('apple')]);
  });

  it('still prefers the best context after the text moved around', () => {
    const anchor = capture(plain('red apple. green apple.'), 'apple', 1);
    const moved = plain('red apple. intro. green apple.');
    expect(findAnchor(moved, anchor)?.from).toBe(moved.positions[moved.text.lastIndexOf('apple')]);
  });

  it('breaks a tie by taking the first occurrence', () => {
    const anchor = { quote: 'apple', prefix: 'zzz', suffix: 'zzz' };
    const dt = plain('apple and apple');
    expect(findAnchor(dt, anchor)?.from).toBe(1);
  });

  it('handles overlapping occurrences', () => {
    const dt = plain('aaaa');
    expect(findAnchor(dt, { quote: 'aa', prefix: 'aa', suffix: '' })?.from).toBe(3);
  });

  it('handles Unicode quotes', () => {
    const dt = plain('Grüße 😀 an alle');
    const anchor = capture(dt, '😀 an');
    expect(quoted(dt, findAnchor(dt, anchor))).toBe('😀 an');
  });

  it('matches a quote at the 1000-character cap', () => {
    const long = 'x'.repeat(1000);
    const dt = plain(`a ${long} b`);
    const anchor = capture(dt, long);
    expect(isNoteAnchor(anchor)).toBe(true);
    expect(isNoteAnchor({ ...anchor, quote: `${long}x` })).toBe(false);
    expect(quoted(dt, findAnchor(dt, anchor))).toBe(long);
  });

  it('re-matches 200 notes on a long page quickly', () => {
    const dt = plain(Array.from({ length: 2000 }, (_, i) => `sentence number ${i} is here.`).join(' '));
    const anchors = Array.from({ length: 200 }, (_, i) => capture(dt, `number ${i * 10} is`));
    const started = performance.now();
    for (const anchor of anchors) expect(findAnchor(dt, anchor)).not.toBeNull();
    expect(performance.now() - started).toBeLessThan(200);
  });
});

// ---------- On a real editor document ----------

async function withEditor<T>(markdown: string, use: (editor: Editor) => T | Promise<T>): Promise<T> {
  const root = document.createElement('div');
  document.body.append(root);
  const editor = await createEditor({
    root,
    value: markdown,
    ariaLabel: 'test',
    placeholder: '',
    portals: { show: () => {}, hide: () => {} },
    onChange: () => {},
    onSlash: () => {},
    onSlashKey: () => false,
  });
  try {
    return await use(editor);
  } finally {
    await editor.destroy();
    root.remove();
  }
}

const docOf = (editor: Editor) => editor.action((ctx) => ctx.get(editorViewCtx).state.doc);
const parse = (editor: Editor, markdown: string) => editor.action((ctx) => ctx.get(parserCtx)(markdown));

describe('anchors on editor documents', () => {
  const page = [
    '# Heading',
    '',
    'First **bold** paragraph with a [link](https://example.test).',
    '',
    '[snippet](/snippets/0b5c0e7e-0000-4000-8000-000000000001 "embed")',
    '',
    '- item one',
    '- item two',
    '',
    '```bash',
    'echo hi',
    '```',
    '',
  ].join('\n');

  it('reads text without Markdown syntax, blocks on their own lines, embeds as nothing', () =>
    withEditor(page, (editor) => {
      expect(docText(docOf(editor)).text).toBe(
        'Heading\nFirst bold paragraph with a link.\nitem one\nitem two\necho hi',
      );
    }));

  it('selects exactly the quoted text, across marks and across blocks', () =>
    withEditor(page, (editor) => {
      const doc = docOf(editor);
      const dt = docText(doc);
      for (const quote of ['bold paragraph with a link', 'link.\nitem one', 'Heading', 'echo hi']) {
        const anchor = capture(dt, quote);
        const range = findAnchor(dt, anchor)!;
        expect(doc.textBetween(range.from, range.to, '\n')).toBe(quote);
      }
    }));

  it('a selection over an embed keeps the text on both sides', () =>
    withEditor(page, (editor) => {
      const doc = docOf(editor);
      const dt = docText(doc);
      const from = dt.positions[dt.text.indexOf('link.')];
      const to = dt.positions[dt.text.indexOf('item one') + 4];
      expect(captureAnchor(dt, from, to)?.quote).toBe('link.\nitem');
    }));

  it('raw Markdown → editor gives the same text, so anchors still match', () =>
    withEditor(page, (editor) => {
      const dt = docText(docOf(editor));
      const anchors = ['bold', 'item two', 'echo'].map((quote) => capture(dt, quote));
      const markdown = editor.action(getMarkdown());
      const reparsed = docText(parse(editor, markdown));
      expect(reparsed.text).toBe(dt.text);
      for (const anchor of anchors) expect(findAnchor(reparsed, anchor)).toEqual(findAnchor(dt, anchor));
    }));

  it.each(createSeedData().pages.map((p) => [p.title, p.contentMd]))('seed page "%s": positions map back to the text', (_title, markdown) =>
    withEditor(markdown, (editor) => {
      const doc = docOf(editor);
      const dt = docText(doc);
      expect(dt.positions).toHaveLength(dt.text.length);
      for (let i = 1; i < dt.positions.length; i++) expect(dt.positions[i]).toBeGreaterThan(dt.positions[i - 1]);
      dt.text.split('\n').filter((line) => line.trim()).forEach((line) => {
        const range = findAnchor(dt, { quote: line, prefix: '', suffix: '' })!;
        expect(doc.textBetween(range.from, range.to)).toBe(line);
      });
    }));
});
