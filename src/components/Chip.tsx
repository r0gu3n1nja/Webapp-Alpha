import type { ReactNode } from 'react';
import styles from './Chip.module.css';

/** One choice in a row of pill-shaped choices, such as topics. */
export function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={styles.chip} aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}
