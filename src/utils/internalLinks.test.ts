import { describe, expect, it } from 'vitest';
import type { AccessibleTitleIndex } from './internalLinks';
import { resolveInternalHref, resolveLinkTextForSearch } from './internalLinks';

const INDEX: AccessibleTitleIndex = {
  topics: new Map([['t1', 'Open Topic']]),
  pages: new Map([['t1/p1', 'Open Page']]),
  notes: new Map([['n1', 'Open Note']]),
  snippets: new Map([['s1', 'Open Snippet']]),
  whiteboards: new Map([['b1', 'Open Board']]),
};
const resolve = (href: string) => resolveInternalHref(href, INDEX);
const search = (md: string) => resolveLinkTextForSearch(md, resolve);

describe('resolveInternalHref', () => {
  it('resolves every internal item path, ignoring query and hash', () => {
    expect(resolve('/topics/t1')?.label).toBe('Open Topic');
    expect(resolve('/topics/t1/p1#x')?.label).toBe('Open Page');
    expect(resolve('/notes/n1?a=1')?.label).toBe('Open Note');
    expect(resolve('/snippets/s1')?.label).toBe('Open Snippet');
    expect(resolve('/boards/b1')?.label).toBe('Open Board');
  });

  it('labels inaccessible items "Unavailable item"', () => {
    expect(resolve('/boards/hidden')).toEqual({ accessible: false, label: 'Unavailable item' });
    expect(resolve('/topics/t1/hidden')?.label).toBe('Unavailable item');
  });

  it('ignores external and non-item links', () => {
    expect(resolve('https://example.test/boards/b1')).toBeNull();
    expect(resolve('/settings')).toBeNull();
  });
});

describe('resolveLinkTextForSearch', () => {
  it('replaces inline link text with the resolved label', () => {
    expect(search('See [Secret plan](/boards/hidden) and [x](/topics/t1).')).toBe(
      'See Unavailable item and Open Topic.',
    );
  });

  it('handles link titles, angle-bracket hrefs and nested brackets', () => {
    expect(search('[a [Secret] b](/boards/hidden "Secret title")')).toBe('Unavailable item');
    expect(search("[Secret](</notes/hidden> 'Secret')")).toBe('Unavailable item');
  });

  it('handles full, collapsed and shortcut reference links and drops their definitions', () => {
    const md = [
      'Full [Secret one][ref], collapsed [Secret Two][], shortcut [secret two].',
      '',
      '[ref]: /boards/hidden "Secret title"',
      '[Secret two]: /snippets/s1',
    ].join('\n');
    const out = search(md);
    expect(out).not.toMatch(/Secret|secret/);
    expect(out).toContain('Full Unavailable item, collapsed Open Snippet, shortcut Open Snippet.');
  });

  it('leaves external links, images and unknown references alone', () => {
    const md = '[docs](https://example.test) ![diagram](/boards/b1) [not a ref] [x](/settings)';
    expect(search(md)).toBe(md);
  });

  it('keeps definitions for external links', () => {
    const md = '[site][s]\n\n[s]: https://example.test';
    expect(search(md)).toBe(md);
  });
});
