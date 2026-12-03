import { describe, expect, it } from 'vitest';
import { MEDIA_MAX_BYTES, MediaError } from '../data/media';
import { compressImage, fitWithin, shrinkToLimit } from './imageCompress';

describe('fitWithin', () => {
  it.each([
    [4000, 3000, { width: 1600, height: 1200 }],
    [3000, 4000, { width: 1200, height: 1600 }],
    [800, 600, { width: 800, height: 600 }],
    [1600, 10, { width: 1600, height: 10 }],
    [10000, 1, { width: 1600, height: 1 }],
  ])('%i×%i → %o', (w, h, expected) => {
    expect(fitWithin(w, h, 1600)).toEqual(expected);
  });
});

describe('shrinkToLimit', () => {
  const blob = (size: number) => new Blob([new Uint8Array(size)]);

  it('stops at the first result within 2 MB', async () => {
    const calls: Array<[number, number]> = [];
    const out = await shrinkToLimit(async (scale, quality) => {
      calls.push([scale, quality]);
      return blob(quality > 0.65 ? MEDIA_MAX_BYTES + 1 : MEDIA_MAX_BYTES);
    });
    expect(out.size).toBe(MEDIA_MAX_BYTES);
    expect(calls).toEqual([[1, 0.82], [1, 0.7], [1, 0.6]]);
  });

  it('scales down after the quality steps, then gives up', async () => {
    const calls: number[] = [];
    await expect(shrinkToLimit(async (scale) => (calls.push(scale), blob(MEDIA_MAX_BYTES + 1)))).rejects.toBeInstanceOf(MediaError);
    expect(calls).toEqual([1, 1, 1, 0.75, 0.5]);
  });
});

describe('compressImage', () => {
  it.each(['image/svg+xml', 'text/html', 'application/pdf', ''])('refuses %j before decoding', async (type) => {
    await expect(compressImage(new Blob(['<svg/>'], { type }))).rejects.toThrow('Use a PNG, JPEG, WebP or GIF image.');
  });
});
