import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { THEME_OPTIONS } from '../types/models';
import { readScene } from '../features/whiteboards/sceneAutosave';
import styles from './ItemEmbed.module.css';

/**
 * A minimized, read-only picture of a board: a static SVG from Excalidraw's exportToSvg.
 * Excalidraw (about 1 MB) is imported only when a preview is on screen.
 */
export function BoardPreview({ scene, title }: { scene: unknown; title: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  // Follows the latest scene: an empty new board becomes drawable once the Owner draws on it.
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const { theme } = useTheme();
  const dark = THEME_OPTIONS.find((option) => option.id === theme)?.polarity !== 'Light';

  useEffect(() => {
    let cancelled = false;
    // Same self-hosted font folder as WhiteboardCanvas; must be set before Excalidraw loads a font.
    window.EXCALIDRAW_ASSET_PATH = `${import.meta.env.BASE_URL}excalidraw-assets/`;
    import('@excalidraw/excalidraw')
      .then(({ exportToSvg }) => {
        const { elements, appState } = readScene<Parameters<typeof exportToSvg>[0]['elements'][number]>(scene);
        if (elements.length === 0) {
          throw new Error('empty');
        }
        return exportToSvg({
          elements,
          appState: { ...appState, exportBackground: true, exportWithDarkMode: dark },
          files: null,
        });
      })
      .then((svg) => {
        if (cancelled || !hostRef.current) {
          return;
        }
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', `Preview of ${title}`);
        svg.removeAttribute('width');
        svg.removeAttribute('height');
        hostRef.current.replaceChildren(svg);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) {
          hostRef.current?.replaceChildren();
          setState('failed');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [scene, title, dark]);

  return (
    <div className={styles.boardPreview}>
      {state === 'loading' ? (
        <p className={styles.muted} role="status">
          Loading preview…
        </p>
      ) : state === 'failed' ? (
        <p className={styles.muted}>No preview: the board is empty or could not be drawn.</p>
      ) : null}
      {/* Filled by hand with the SVG, so React renders no children here. */}
      <div ref={hostRef} className={styles.previewHost} />
    </div>
  );
}
