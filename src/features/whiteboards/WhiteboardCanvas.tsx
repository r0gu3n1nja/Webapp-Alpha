import { CaptureUpdateAction, Excalidraw, restoreElements } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { ComponentProps } from 'react';
import { useEffect, useRef } from 'react';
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
export type ExcalidrawApi = Parameters<NonNullable<ExcalidrawProps['excalidrawAPI']>>[0];

/** Excalidraw with the image tool, embeds, library and Mermaid/AI tools locked off. */
export function WhiteboardCanvas(
  props: Omit<ExcalidrawProps, 'UIOptions' | 'validateEmbeddable' | 'aiEnabled' | 'onPaste'>,
) {
  const apiRef = useRef<ExcalidrawApi | null>(null);
  const sceneTextSeenRef = useRef(false);
  const { excalidrawAPI, onChange } = props;

  // Text measured before its font loaded keeps the fallback font's width (clipped text); re-measure once fonts are in.
  const remeasureText = () => {
    const api = apiRef.current;
    const elements = api?.getSceneElementsIncludingDeleted() ?? [];
    if (api && elements.some((element) => element.type === 'text')) {
      api.updateScene({
        elements: restoreElements(elements, null, { refreshDimensions: true, repairBindings: true }),
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    }
  };

  useEffect(() => {
    document.fonts.addEventListener('loadingdone', remeasureText);
    return () => document.fonts.removeEventListener('loadingdone', remeasureText);
    // remeasureText only reads apiRef, so the first render's copy stays valid.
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
          // Fonts already loaded by an earlier board fire no 'loadingdone', so also re-measure once the scene has text.
          if (!sceneTextSeenRef.current && elements.some((element) => element.type === 'text')) {
            sceneTextSeenRef.current = true;
            void document.fonts.ready.then(remeasureText);
          }
          onChange?.(elements, appState, files);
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
