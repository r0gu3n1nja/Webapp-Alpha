import { describe, expect, it, vi } from 'vitest';

vi.mock('@excalidraw/excalidraw', () => ({
  CaptureUpdateAction: { NEVER: 'NEVER' },
  restoreElements: vi.fn((elements: unknown[]) => elements.map((element) => ({ ...(element as object), remeasured: true }))),
}));

const { restoreElements } = await import('@excalidraw/excalidraw');
const { createTextRemeasureTrigger, remeasureText } = await import('./textRemeasure');

function fakeApi(elements: { type: string }[]) {
  return {
    getSceneElementsIncludingDeleted: vi.fn(() => elements),
    updateScene: vi.fn(),
  } as unknown as Parameters<typeof remeasureText>[0] & { updateScene: ReturnType<typeof vi.fn> };
}

describe('remeasureText', () => {
  it('re-measures text with refreshed dimensions and without an undo entry', () => {
    const api = fakeApi([{ type: 'rectangle' }, { type: 'text' }]);
    remeasureText(api);
    expect(restoreElements).toHaveBeenCalledWith(expect.any(Array), null, {
      refreshDimensions: true,
      repairBindings: true,
    });
    expect(api.updateScene).toHaveBeenCalledWith({
      elements: [
        { type: 'rectangle', remeasured: true },
        { type: 'text', remeasured: true },
      ],
      captureUpdate: 'NEVER',
    });
  });

  it('does nothing without text or before the canvas is ready', () => {
    const api = fakeApi([{ type: 'rectangle' }]);
    remeasureText(api);
    remeasureText(null);
    expect(api.updateScene).not.toHaveBeenCalled();
  });
});

describe('createTextRemeasureTrigger', () => {
  const fakeFonts = () => Object.assign(new EventTarget(), { ready: Promise.resolve() });

  it('re-measures on every font load while listening', () => {
    const fonts = fakeFonts();
    const remeasure = vi.fn();
    const stop = createTextRemeasureTrigger(remeasure, fonts).listen();
    fonts.dispatchEvent(new Event('loadingdone'));
    fonts.dispatchEvent(new Event('loadingdone'));
    stop();
    fonts.dispatchEvent(new Event('loadingdone'));
    expect(remeasure).toHaveBeenCalledTimes(2);
  });

  it('re-measures once, after fonts are ready, when the first scene with text arrives', async () => {
    const fonts = fakeFonts();
    const remeasure = vi.fn();
    const trigger = createTextRemeasureTrigger(remeasure, fonts);
    trigger.sceneChanged([{ type: 'rectangle' }]);
    trigger.sceneChanged([{ type: 'text' }]);
    expect(remeasure).not.toHaveBeenCalled(); // waits for fonts.ready
    await fonts.ready;
    trigger.sceneChanged([{ type: 'text' }]);
    await fonts.ready;
    expect(remeasure).toHaveBeenCalledTimes(1);
  });
});
