import { describe, expect, it } from 'vitest';
import type { AccessibleTitleIndex } from './internalLinks';
import type { SharedView } from '../types/models';
import { resolveInternalHref, resolveLinkTextForSearch, resolveSharedHref } from './internalLinks';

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
  it('searches snippet/board blocks by the resolved title, never a hidden one', () => {
    expect(search('[snippet](/snippets/s1 "embed")\n\n[whiteboard](/boards/hidden "link")')).toBe(
      'Open Snippet\n\nUnavailable item',
    );
  });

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

describe('resolveSharedHref', () => {
  const T = '2026-01-01T00:00:00.000Z';
  const VIEW: SharedView = {
    kind: 'topic',
    topic: { name: 'Shared Topic', description: '', color: '#14B8A6', icon: null, updatedAt: T },
    pages: [{ id: 'p1', title: 'Shared Page', contentMd: '', order: 0, updatedAt: T }],
    snippets: [{ id: 's1', title: 'Shared Snippet', language: 'bash', code: '', description: '', tags: [], updatedAt: T }],
    boards: [{ id: 'b1', title: 'Shared Board', pageId: null, updatedAt: T }],
  };
  const shared = (href: string, view: SharedView = VIEW) => resolveSharedHref(href, view, 'tok');

  it('maps bundle pages, snippets and boards to their share routes', () => {
    expect(shared('/topics/t1/p1#part')).toEqual({ accessible: true, label: 'Shared Page', to: '/s/tok/pages/p1' });
    expect(shared('/snippets/s1')).toEqual({ accessible: true, label: 'Shared Snippet', to: '/s/tok/snippets/s1' });
    expect(shared('/boards/b1?x=1')).toEqual({ accessible: true, label: 'Shared Board', to: '/s/tok/boards/b1' });
  });

  it('shows notes, the topic and items outside the bundle as "Unavailable item" with no title', () => {
    for (const href of ['/notes/n1', '/topics/t1', '/topics/t1/hidden', '/snippets/hidden', '/boards/hidden']) {
      expect(shared(href)).toEqual({ accessible: false, label: 'Unavailable item' });
    }
  });

  it('resolves nothing from a single snippet or board link', () => {
    const single: SharedView = { kind: 'whiteboard', board: { title: 'B', scene: {}, updatedAt: T } };
    expect(shared('/boards/b1', single)).toEqual({ accessible: false, label: 'Unavailable item' });
  });

  it('ignores external and non-item links', () => {
    expect(shared('https://example.test/boards/b1')).toBeNull();
    expect(shared('/settings')).toBeNull();
  });
});
