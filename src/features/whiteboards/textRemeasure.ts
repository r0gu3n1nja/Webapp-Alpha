import { CaptureUpdateAction, restoreElements } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';

type SceneApi = Pick<ExcalidrawImperativeAPI, 'getSceneElementsIncludingDeleted' | 'updateScene'>;

/** Text measured before its font loaded keeps the fallback font's width (clipped text); re-measure it. */
export function remeasureText(api: SceneApi | null) {
  const elements = api?.getSceneElementsIncludingDeleted() ?? [];
  if (api && elements.some((element) => element.type === 'text')) {
    api.updateScene({
      elements: restoreElements(elements, null, { refreshDimensions: true, repairBindings: true }),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }
}

/**
 * Calls `remeasure` whenever fonts finish loading (while listening), and once the first scene with text
 * arrives (fonts already loaded by an earlier board fire no 'loadingdone').
 */
export function createTextRemeasureTrigger(
  remeasure: () => void,
  fonts: EventTarget & { ready: Promise<unknown> } = document.fonts,
) {
  let sceneTextSeen = false;
  return {
    sceneChanged(elements: readonly { type: string }[]) {
      if (!sceneTextSeen && elements.some((element) => element.type === 'text')) {
        sceneTextSeen = true;
        void fonts.ready.then(remeasure);
      }
    },
    listen() {
      fonts.addEventListener('loadingdone', remeasure);
      return () => fonts.removeEventListener('loadingdone', remeasure);
    },
  };
}
