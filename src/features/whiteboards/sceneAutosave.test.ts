import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../../types/models';
import { AUTOSAVE_DEBOUNCE_MS, createSceneAutosave, readScene } from './sceneAutosave';

const OWNER: User = { id: 'owner', name: 'Owner', email: 'owner@example.test', role: 'owner' };
const el = (id: string, version: number, isDeleted = false) => ({ id, version, isDeleted });
type El = ReturnType<typeof el>;

function setup(savedElements: El[] = [el('a', 3)], savedBackground: string | undefined = '#ffffff') {
  const save = vi.fn((_scene: unknown, _viewer: unknown) => Promise.resolve());
  const onStatus = vi.fn();
  const onError = vi.fn();
  const onLargeScene = vi.fn();
  const autosave = createSceneAutosave<El>({ savedElements, savedBackground, save, onStatus, onError, onLargeScene });
  return { autosave, save, onStatus, onError, onLargeScene };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('scene autosave', () => {
  it('skips a scene that matches the saved board (opening a board writes nothing)', async () => {
    const { autosave, save, onStatus } = setup();
    autosave.change([el('a', 3)], '#ffffff', OWNER);
    await vi.runAllTimersAsync();
    autosave.flush();
    expect(save).not.toHaveBeenCalled();
    expect(onStatus).not.toHaveBeenCalled();
  });

  it('compares against the saved board, so a first change that is a real edit is saved', async () => {
    const { autosave, save } = setup();
    autosave.change([el('a', 4)], '#ffffff', OWNER);
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('treats the canvas default background as unchanged when the board was saved without one', async () => {
    const { autosave, save } = setup([], undefined);
    autosave.change([], '#ffffff', OWNER);
    await vi.runAllTimersAsync();
    expect(save).not.toHaveBeenCalled();
    autosave.change([], '#ffc9c9', OWNER);
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('ignores repeated onChange calls with no element changes (selection, scroll, hover)', async () => {
    const { autosave, save } = setup();
    autosave.change([el('a', 4)], '#ffffff', OWNER);
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS - 100);
    autosave.change([el('a', 4)], '#ffffff', OWNER); // must not push the save back
    vi.advanceTimersByTime(100);
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(1);
    autosave.change([el('a', 4)], '#ffffff', OWNER); // same as what was just saved
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('debounces edits into one save of the latest scene, dropping deleted elements', async () => {
    const { autosave, save, onStatus } = setup();
    autosave.change([el('a', 4)], '#ffffff', OWNER);
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS - 1);
    autosave.change([el('a', 5), el('b', 1, true)], '#ffffff', OWNER);
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS - 1);
    expect(save).not.toHaveBeenCalled();
    expect(onStatus).toHaveBeenLastCalledWith('saving');
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ elements: [el('a', 5)], appState: { viewBackgroundColor: '#ffffff' } }, OWNER);
    expect(onStatus).toHaveBeenLastCalledWith('saved');
  });

  it('flushes a pending edit immediately on leave, and only once', async () => {
    const { autosave, save } = setup();
    autosave.change([el('a', 4)], '#ffffff', OWNER);
    autosave.flush();
    expect(save).toHaveBeenCalledTimes(1); // synchronously, before the debounce
    await vi.runAllTimersAsync();
    autosave.flush();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('saves as the viewer who made the edit, even if the flush happens later', async () => {
    const { autosave, save } = setup();
    autosave.change([el('a', 4)], '#ffffff', OWNER);
    // e.g. the Owner toggles "Viewing as Friend" now; the page stops calling change() and the timer fires
    await vi.runAllTimersAsync();
    expect(save.mock.calls[0][1]).toBe(OWNER);
  });

  it('reports a failed save and retries the same scene on the next flush', async () => {
    const { autosave, save, onStatus, onError } = setup();
    save.mockRejectedValueOnce(new Error('quota'));
    autosave.change([el('a', 4)], '#ffffff', OWNER);
    autosave.flush();
    await vi.runAllTimersAsync();
    expect(onStatus).toHaveBeenLastCalledWith('error');
    expect(onError).toHaveBeenCalledWith(new Error('quota'));
    autosave.flush();
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0]).toEqual(save.mock.calls[0][0]);
    expect(onStatus).toHaveBeenLastCalledWith('saved');
  });

  it('warns once when the scene passes 1 MB', async () => {
    const { autosave, onLargeScene } = setup();
    const big = { ...el('a', 4), points: 'x'.repeat(1_000_001) };
    autosave.change([big], '#ffffff', OWNER);
    autosave.flush();
    autosave.change([{ ...big, version: 5 }], '#ffffff', OWNER);
    autosave.flush();
    await vi.runAllTimersAsync();
    expect(onLargeScene).toHaveBeenCalledTimes(1);
  });
});

describe('readScene', () => {
  it('keeps elements and a string background, and tolerates junk', () => {
    expect(readScene({ elements: [el('a', 1)], appState: { viewBackgroundColor: '#123456' } })).toEqual({
      elements: [el('a', 1)],
      appState: { viewBackgroundColor: '#123456' },
    });
    expect(readScene({ elements: 'nope', appState: { viewBackgroundColor: 5 } })).toEqual({
      elements: [],
      appState: { viewBackgroundColor: undefined },
    });
    expect(readScene(null).elements).toEqual([]);
  });
});
