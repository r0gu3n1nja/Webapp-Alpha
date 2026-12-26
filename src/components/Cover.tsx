import type { CSSProperties, ReactNode } from 'react';
import type { Cover as CoverName } from '../utils/covers';
import styles from './Cover.module.css';

const { lineA, lineB, fillA, fillB } = styles;

type Motif = CoverName extends `${infer M}-${number}` ? M : never;

const MOTIFS: Record<Motif, ReactNode> = {
  flow: (
    <>
      <path
        className={lineA}
        strokeWidth={6}
        d="M-6 46C110 46 130 110 366 110M-6 82C110 82 130 110 366 110M-6 138C110 138 130 110 366 110M-6 174C110 174 130 110 366 110"
      />
      <path className={lineB} strokeWidth={16} d="M200 110H366" />
    </>
  ),
  core: (
    <>
      <circle className={lineA} strokeWidth={6} cx={180} cy={110} r={78} />
      <circle className={lineA} strokeWidth={6} cx={180} cy={110} r={46} />
      <circle className={fillB} cx={180} cy={110} r={18} />
      <circle className={fillB} cx={258} cy={110} r={12} />
      <circle className={fillB} cx={141} cy={42} r={12} />
      <circle className={fillB} cx={141} cy={178} r={12} />
    </>
  ),
  blocks: (
    <>
      <rect className={fillA} x={40} y={120} width={80} height={60} rx={8} />
      <rect className={fillA} x={140} y={80} width={80} height={100} rx={8} />
      <rect className={fillB} x={240} y={40} width={80} height={140} rx={8} />
    </>
  ),
  lines: (
    <>
      <path className={lineA} strokeWidth={12} d="M40 50H250M40 82H190M40 138H300M40 170H160" />
      <path className={lineB} strokeWidth={5} strokeDasharray="2 14" d="M24 110H336" />
    </>
  ),
  grid: [50, 110, 170].flatMap((y) =>
    [60, 120, 180, 240, 300].map((x) => {
      const big = y === 110 ? x === 120 || x === 240 : y === 170 && x === 180;
      return <circle key={`${x},${y}`} className={big ? fillB : fillA} cx={x} cy={y} r={big ? 22 : 12} />;
    }),
  ),
  map: (
    <>
      <path className={lineA} strokeWidth={6} strokeDasharray="2 16" d="M76 110H284" />
      <rect className={fillA} x={36} y={70} width={84} height={80} rx={12} />
      <rect className={fillB} x={240} y={70} width={84} height={80} rx={12} />
      <rect className={lineA} strokeWidth={4} x={16} y={30} width={328} height={160} rx={18} />
    </>
  ),
  queue: (
    <>
      <rect className={fillA} x={-18} y={75} width={62} height={70} rx={9} />
      <rect className={fillA} x={59} y={75} width={62} height={70} rx={9} />
      <rect className={fillA} x={136} y={75} width={62} height={70} rx={9} />
      <rect className={fillB} x={213} y={75} width={62} height={70} rx={9} />
      <path className={lineB} strokeWidth={7} strokeDasharray="2 16" d="M292 110H366" />
      <path className={lineA} strokeWidth={4} opacity={0.6} d="M0 48H275M0 172H275" />
    </>
  ),
};

/** A document's drawn cover (docs/V2.md, "Covers"): decoration only, coloured by the theme's cover tokens. */
export function Cover({ cover }: { cover: CoverName }) {
  const [motif, palette] = cover.split('-') as [Motif, string];
  const colours = {
    '--ground': `var(--cover-${palette}-ground)`,
    '--a': `var(--cover-${palette}-a)`,
    '--b': `var(--cover-${palette}-b)`,
  } as CSSProperties;
  return (
    <svg className={styles.cover} style={colours} viewBox="0 0 360 220" aria-hidden="true" focusable="false">
      {MOTIFS[motif]}
    </svg>
  );
}
