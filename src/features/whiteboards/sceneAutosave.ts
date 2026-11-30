import type { Viewer } from '../../types/models';

export const AUTOSAVE_DEBOUNCE_MS = 800;
// localStorage holds ~5 M UTF-16 chars for the whole app; warn well before one board eats it.
export const SCENE_WARN_CHARS = 1_000_000;

export type SaveStatus = 'saved' | 'saving' | 'error';

interface SceneElement {
  version: number;
  isDeleted: boolean;
}

export interface SavedScene<E> {
  elements: E[];
  appState: { viewBackgroundColor: string };
}

interface AutosaveOptions<E> {
  /** The scene as saved in the store; unchanged scenes are compared against it. */
  savedElements: readonly SceneElement[];
  /** Undefined when the board was saved without one; the canvas default then counts as unchanged. */
  savedBackground: string | undefined;
  save: (scene: SavedScene<E>, viewer: Viewer) => Promise<unknown>;
  onStatus: (status: SaveStatus) => void;
  onError: (err: unknown) => void;
  onLargeScene: () => void;
}

function sceneSig(elements: readonly SceneElement[], background: string) {
  return `${elements.reduce((sum, element) => sum + element.version, 0)}|${background}`;
}

/** The saved scene is `unknown` in the model; keep only what the canvas understands. */
export function readScene<E>(scene: unknown) {
  const value = (scene ?? {}) as { elements?: unknown; appState?: { viewBackgroundColor?: unknown } };
  const background = value.appState?.viewBackgroundColor;
  return {
    elements: (Array.isArray(value.elements) ? value.elements : []) as E[],
    appState: { viewBackgroundColor: typeof background === 'string' ? background : undefined },
  };
}

/**
 * Debounced scene autosave. Excalidraw's onChange also fires on selection, scroll and hover;
 * element versions only move on real edits, so a save is scheduled only when they (or the background) change.
 */
export function createSceneAutosave<E extends SceneElement>(options: AutosaveOptions<E>) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let savedSig: string | null = null;
  let warned = false;
  // viewer = who edited, so toggling "Viewing as Friend" mid-debounce still saves as the Owner
  let pending: { sig: string; elements: readonly E[]; background: string; viewer: Viewer } | null = null;

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const current = pending;
    if (!current) {
      return;
    }
    pending = null;
    const scene = {
      elements: current.elements.filter((element) => !element.isDeleted),
      appState: { viewBackgroundColor: current.background },
    };
    if (!warned && JSON.stringify(scene).length > SCENE_WARN_CHARS) {
      warned = true;
      options.onLargeScene();
    }
    options
      .save(scene, current.viewer)
      .then(() => {
        savedSig = current.sig;
        if (!pending) {
          options.onStatus('saved');
        }
      })
      .catch((err: unknown) => {
        pending ??= current; // keep the unsaved scene so the next change or flush retries it
        options.onStatus('error');
        options.onError(err);
      });
  };

  const change = (elements: readonly E[], background: string, viewer: Viewer) => {
    const sig = sceneSig(elements, background);
    savedSig ??= sceneSig(options.savedElements, options.savedBackground ?? background);
    if (sig === (pending?.sig ?? savedSig)) {
      return;
    }
    pending = { sig, elements, background, viewer };
    options.onStatus('saving');
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(flush, AUTOSAVE_DEBOUNCE_MS);
  };

  return { change, flush };
}
