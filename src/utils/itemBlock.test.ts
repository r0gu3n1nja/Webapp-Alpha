import { describe, expect, it } from 'vitest';
import { formatItemBlock, readItemBlock } from './itemBlock';

describe('item blocks', () => {
  it('reads snippet and board blocks in both modes', () => {
    expect(readItemBlock('/snippets/abc-1', 'embed', 'snippet')).toEqual({ kind: 'snippet', id: 'abc-1', mode: 'embed' });
    expect(readItemBlock('/boards/b_2', 'link', 'whiteboard')).toEqual({ kind: 'whiteboard', id: 'b_2', mode: 'link' });
  });

  it('ignores other links', () => {
    expect(readItemBlock('/snippets/abc', undefined, 'snippet')).toBeNull();
    expect(readItemBlock('/snippets/abc', 'other', 'snippet')).toBeNull();
    expect(readItemBlock('/snippets/abc', 'embed', 'My title')).toBeNull();
    expect(readItemBlock('/boards/abc', 'embed', 'snippet')).toBeNull();
    expect(readItemBlock('/notes/abc', 'embed', 'snippet')).toBeNull();
    expect(readItemBlock('/topics/t/p', 'embed', 'snippet')).toBeNull();
    expect(readItemBlock('/snippets/a b', 'embed', 'snippet')).toBeNull();
    expect(readItemBlock('/snippets/a)(', 'embed', 'snippet')).toBeNull();
    expect(readItemBlock('https://x.test/snippets/abc', 'embed', 'snippet')).toBeNull();
  });

  it('formats back to the same text', () => {
    const text = '[whiteboard](/boards/b1 "embed")';
    expect(formatItemBlock({ kind: 'whiteboard', id: 'b1', mode: 'embed' })).toBe(text);
  });
});
