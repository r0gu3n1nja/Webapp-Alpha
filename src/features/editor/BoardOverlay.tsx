import { Suspense, lazy, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import styles from './MarkdownEditor.module.css';

const WhiteboardPage = lazy(() => import('../whiteboards/WhiteboardPage').then((m) => ({ default: m.WhiteboardPage })));

/**
 * A board drawn full-screen over the page. The page behind is inert rather than Tab being trapped:
 * Excalidraw needs Tab and Escape itself, and its dialogs render on <body>, outside this overlay.
 */
export function BoardOverlay({ boardId, onClose }: { boardId: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const behind = document.getElementById('main')?.parentElement;
    behind?.setAttribute('inert', '');
    ref.current?.focus();
    return () => behind?.removeAttribute('inert');
  }, []);

  return createPortal(
    <div ref={ref} className={styles.boardOverlay} role="dialog" aria-modal="true" tabIndex={-1} aria-label="Draw on the new whiteboard">
      <Suspense fallback={<p role="status">Loading whiteboard…</p>}>
        <WhiteboardPage boardId={boardId} onClose={onClose} />
      </Suspense>
    </div>,
    document.body,
  );
}
