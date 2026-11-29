import { Excalidraw } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { ComponentProps } from 'react';
import styles from './WhiteboardCanvas.module.css';

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

// Fonts are copied here by scripts/copy-excalidraw-assets.mjs; must be set before Excalidraw loads a font.
window.EXCALIDRAW_ASSET_PATH = `${import.meta.env.BASE_URL}excalidraw-assets/`;

type ExcalidrawProps = ComponentProps<typeof Excalidraw>;

export function WhiteboardCanvas(props: ExcalidrawProps) {
  return (
    <div className={styles.canvas}>
      <Excalidraw {...props} />
    </div>
  );
}
