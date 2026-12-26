import { describe, expect, it } from 'vitest';
import { COVER_MOTIFS, COVER_PALETTES, coverFor, isCover, nextCover, randomCover } from './covers';
import type { Cover } from './covers';

describe('covers', () => {
  it('accepts exactly the 42 motif and palette pairs', () => {
    for (const motif of COVER_MOTIFS) for (const palette of COVER_PALETTES) expect(isCover(`${motif}-${palette}`)).toBe(true);
    for (const bad of ['flow-0', 'flow-7', 'flow', 'FLOW-1', 'flow-1 ', 'flow-1\n', 'x-flow-1', 'wave-1', '', null, undefined, 1, ['flow-1']]) {
      expect(isCover(bad)).toBe(false);
    }
  });

  it('keeps a saved cover and works out a stable one otherwise', () => {
    expect(coverFor({ id: 'a', cover: 'map-3' })).toBe('map-3');
    const id = '0b5c0e7e-0000-4000-8000-000000000001';
    expect(coverFor({ id })).toBe('grid-5'); // fixed: a document must not change its cover between releases
    expect(coverFor({ id, cover: 'wave-9' })).toBe(coverFor({ id }));
  });

  it('spreads ids over every cover', () => {
    const seen = new Set(Array.from({ length: 2000 }, (_, i) => coverFor({ id: `0b5c0e7e-0000-4000-8000-${String(i).padStart(12, '0')}` })));
    expect(seen.size).toBe(42);
  });

  it('visits all 42 covers in 42 presses and comes back', () => {
    let cover: Cover = 'blocks-4';
    const seen = new Set<string>();
    for (let i = 0; i < 42; i += 1) {
      cover = nextCover(cover);
      expect(isCover(cover)).toBe(true);
      seen.add(cover);
    }
    expect(seen.size).toBe(42);
    expect(cover).toBe('blocks-4');
  });

  it('picks a valid random cover', () => {
    for (let i = 0; i < 100; i += 1) expect(isCover(randomCover())).toBe(true);
  });
});
