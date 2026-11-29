import { Excalidraw } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { ComponentProps } from 'react';
import { useRef } from 'react';
import { isMaybeMermaidText } from '../../utils/mermaidText';
import styles from './WhiteboardCanvas.module.css';

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

// Fonts are copied here by scripts/copy-excalidraw-assets.mjs; must be set before Excalidraw loads a font.
window.EXCALIDRAW_ASSET_PATH = `${import.meta.env.BASE_URL}excalidraw-assets/`;

type ExcalidrawProps = ComponentProps<typeof Excalidraw>;
type ExcalidrawApi = Parameters<NonNullable<ExcalidrawProps['excalidrawAPI']>>[0];

/** Excalidraw with the image tool, embeds, library and Mermaid/AI tools locked off. */
export function WhiteboardCanvas(
  props: Omit<ExcalidrawProps, 'UIOptions' | 'validateEmbeddable' | 'aiEnabled' | 'onPaste'>,
) {
  const apiRef = useRef<ExcalidrawApi | null>(null);
  const { excalidrawAPI } = props;

  return (
    <div className={styles.canvas}>
      <Excalidraw
        {...props}
        excalidrawAPI={(api) => {
          apiRef.current = api;
          excalidrawAPI?.(api);
        }}
        UIOptions={{ tools: { image: false } }}
        validateEmbeddable={false}
        aiEnabled={false}
        onPaste={(data) => {
          // Excalidraw converts pasted Mermaid text into a diagram; that tool is off here.
          if (!data.elements && data.text && isMaybeMermaidText(data.text)) {
            apiRef.current?.setToast({ message: 'Pasting Mermaid diagrams is turned off on boards.' });
            return false;
          }
          return true;
        }}
      />
    </div>
  );
}
