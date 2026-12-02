import { Excalidraw } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { ComponentProps } from 'react';
import { useEffect, useRef, useState } from 'react';
import { isMaybeMermaidText } from '../../utils/mermaidText';
import { createTextRemeasureTrigger, remeasureText } from './textRemeasure';
import styles from './WhiteboardCanvas.module.css';

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

// Fonts are copied here by scripts/copy-excalidraw-assets.mjs; must be set before Excalidraw loads a font.
window.EXCALIDRAW_ASSET_PATH = `${import.meta.env.BASE_URL}excalidraw-assets/`;

type ExcalidrawProps = ComponentProps<typeof Excalidraw>;
export type ExcalidrawApi = Parameters<NonNullable<ExcalidrawProps['excalidrawAPI']>>[0];

/** Excalidraw with the image tool, embeds, library, Mermaid/AI tools, Open and Reset canvas locked off. */
export function WhiteboardCanvas(
  props: Omit<ExcalidrawProps, 'UIOptions' | 'validateEmbeddable' | 'aiEnabled' | 'onPaste'>,
) {
  const apiRef = useRef<ExcalidrawApi | null>(null);
  const { excalidrawAPI, onChange } = props;

  // Created during render so it sees Excalidraw's first onChange, which can come before effects run.
  const [textRemeasure] = useState(() => createTextRemeasureTrigger(() => remeasureText(apiRef.current)));
  useEffect(() => textRemeasure.listen(), [textRemeasure]);

  useEffect(() => {
    // Excalidraw opens "Reset canvas" on Ctrl/Cmd+Backspace/Delete even with clearCanvas off; text fields keep the key.
    const blockResetShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.isContentEditable || target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if ((event.ctrlKey || event.metaKey) && (event.key === 'Backspace' || event.key === 'Delete') && !typing) {
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', blockResetShortcut, true);
    return () => window.removeEventListener('keydown', blockResetShortcut, true);
  }, []);

  return (
    <div className={styles.canvas}>
      <Excalidraw
        {...props}
        excalidrawAPI={(api) => {
          apiRef.current = api;
          excalidrawAPI?.(api);
        }}
        onChange={(elements, appState, files) => {
          textRemeasure.sceneChanged(elements);
          onChange?.(elements, appState, files);
        }}
        UIOptions={{
          tools: { image: false },
          // View mode = share pages: no image export or scene download either.
          canvasActions: { loadScene: false, clearCanvas: false, ...(props.viewModeEnabled && { export: false, saveAsImage: false }) },
        }}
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
