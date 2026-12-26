// A cover is `<motif>-<palette>`, for example `flow-1` (docs/V2.md, "Covers"). Same rule as the
// check on public.pages.cover.

export const COVER_MOTIFS = ['flow', 'core', 'blocks', 'lines', 'grid', 'map', 'queue'] as const;
export const COVER_PALETTES = [1, 2, 3, 4, 5, 6] as const;

export type Cover = `${(typeof COVER_MOTIFS)[number]}-${(typeof COVER_PALETTES)[number]}`;

const PATTERN = new RegExp(`^(${COVER_MOTIFS.join('|')})-[1-6]$`);
const COVER_COUNT = COVER_MOTIFS.length * COVER_PALETTES.length;

export function isCover(value: unknown): value is Cover {
  return typeof value === 'string' && PATTERN.test(value);
}

/** 7 and 6 are coprime, so the numbers 0 to 41 give each of the 42 covers once. */
function coverAt(n: number): Cover {
  return `${COVER_MOTIFS[n % COVER_MOTIFS.length]}-${COVER_PALETTES[n % COVER_PALETTES.length]}`;
}

/** The saved cover, or one worked out from the id (always the same one for that id). */
export function coverFor(document: { id: string; cover?: string }): Cover {
  if (isCover(document.cover)) {
    return document.cover;
  }
  let hash = 0;
  for (let i = 0; i < document.id.length; i += 1) {
    hash = (hash * 31 + document.id.charCodeAt(i)) >>> 0;
  }
  return coverAt(hash % COVER_COUNT);
}

/** Moves motif and palette on together: 42 presses show all 42 covers and end at the first. */
export function nextCover(cover: Cover): Cover {
  const [motif, palette] = cover.split('-');
  const nextMotif = COVER_MOTIFS[(COVER_MOTIFS.findIndex((item) => item === motif) + 1) % COVER_MOTIFS.length];
  return `${nextMotif}-${COVER_PALETTES[Number(palette) % COVER_PALETTES.length]}`;
}

export function randomCover(): Cover {
  return coverAt(Math.floor(Math.random() * COVER_COUNT));
}
