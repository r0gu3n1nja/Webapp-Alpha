import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { nextCover } from '../utils/covers';
import type { Cover as CoverName } from '../utils/covers';
import { Cover } from './Cover';

it('draws each of the 42 covers, hidden from screen readers', () => {
  const drawn = new Set<string>();
  let cover: CoverName = 'flow-1';
  for (let i = 0; i < 42; i += 1) {
    const html = renderToStaticMarkup(<Cover cover={cover} />);
    expect(html).toMatch(/^<svg [^>]*viewBox="0 0 360 220" aria-hidden="true" focusable="false"/);
    expect(html).toMatch(/<(path|circle|rect) /);
    expect(html).toContain(`var(--cover-${cover.split('-')[1]}-ground)`);
    drawn.add(html);
    cover = nextCover(cover);
  }
  expect(drawn.size).toBe(42);
});
