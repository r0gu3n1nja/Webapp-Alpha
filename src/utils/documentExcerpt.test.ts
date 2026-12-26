import { describe, expect, it } from 'vitest';
import { documentExcerpt } from './documentExcerpt';

const md = (contentMd: string) => documentExcerpt({ contentMd, format: 'markdown' });

describe('documentExcerpt', () => {
  it('keeps only the readable words of Markdown', () => {
    expect(
      md(
        [
          '# Title',
          '',
          '```yaml',
          'secret: code',
          '```',
          '![diagram](media:x.webp)',
          '[snippet](/snippets/0b5c0e7e-0000-4000-8000-000000000001 "embed")',
          '| Stage | Purpose |',
          '| --- | --- |',
          '> **Tip:** read [the _docs_](https://en.wikipedia.org/wiki/A_(b) "t") and `snake_case`<br />now.',
          '',
          '---',
          '## Next',
          '- [x] one *two*',
          '1. ~~three~~ 2 * 3 \\*four\\*',
          '[ref]: https://example.com',
        ].join('\n'),
      ),
    ).toBe('Tip: read the docs and snake_case now. Next one two three 2 * 3 *four*');
  });

  it('drops the leading heading only', () => {
    expect(md('Intro\n\n# Part')).toBe('Intro Part');
    expect(md('#hashtag stays')).toBe('#hashtag stays');
  });

  it('survives a block that is still open where the reading stops', () => {
    expect(md('Words\n\n```js\nconst x = 1;\n')).toBe('Words');
    expect(md(`Words ![big](data:image/png;base64,${'A'.repeat(9000)})`)).toBe('Words');
    expect(md('')).toBe('');
  });

  it('cuts at a word end, at about 140 characters', () => {
    const text = md('word, '.repeat(1000));
    expect(text).toMatch(/word…$/);
    expect(text.length).toBeGreaterThan(125);
    expect(text.length).toBeLessThanOrEqual(141);
    expect(md('a'.repeat(300))).toBe(`${'a'.repeat(140)}…`);
    expect(md('a'.repeat(140))).toBe('a'.repeat(140));
  });

  it('leaves the search text of an HTML document as it is', () => {
    expect(documentExcerpt({ contentMd: '# 1  *not*\n| markup', format: 'html' })).toBe('# 1 *not* | markup');
  });

  it('stays fast on hostile input', () => {
    const start = performance.now();
    for (const part of ['[', '![', '](', '`', '<a', '<!--', '*', '_', '[a](', '> ', '```\n', '- ', '\\', '(', '[a]((']) md(part.repeat(4000));
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
