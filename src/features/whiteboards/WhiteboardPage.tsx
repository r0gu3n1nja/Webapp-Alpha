import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { ArrowLeft, Download, Share2 } from 'lucide-react';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { canEdit } from '../../auth/permissions';
import { Button } from '../../components/Button';
import { PhasePlaceholder } from '../../components/PhasePlaceholder';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { VisibilitySelect } from '../../components/VisibilitySelect';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import type { UpdateWhiteboardPatch } from '../../data/whiteboardMutations';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { THEME_OPTIONS } from '../../types/models';
import type { Page, Topic, Viewer, Whiteboard } from '../../types/models';
import { UNAVAILABLE_ITEM_LABEL } from '../../utils/unavailableItem';
import type { ExcalidrawApi } from './WhiteboardCanvas';
import styles from './WhiteboardPage.module.css';

const WhiteboardCanvas = lazy(() =>
  import('./WhiteboardCanvas').then((m) => ({ default: m.WhiteboardCanvas })),
);

const AUTOSAVE_DEBOUNCE_MS = 800;
// localStorage holds ~5 M UTF-16 chars for the whole app; warn well before one board eats it.
const SCENE_WARN_CHARS = 1_000_000;

type SaveStatus = 'saved' | 'saving' | 'error';
type Pending = {
  sig: string;
  elements: readonly OrderedExcalidrawElement[];
  background: string;
  viewer: Viewer; // who edited, so toggling "Viewing as Friend" mid-debounce still saves as the Owner
};

function sceneSig(elements: readonly { version: number }[], background: string) {
  return `${elements.reduce((sum, element) => sum + element.version, 0)}|${background}`;
}

/** The saved scene is `unknown` in the model; keep only what the canvas understands. */
function readScene(scene: unknown) {
  const value = (scene ?? {}) as { elements?: unknown; appState?: { viewBackgroundColor?: unknown } };
  const background = value.appState?.viewBackgroundColor;
  return {
    elements: (Array.isArray(value.elements) ? value.elements : []) as OrderedExcalidrawElement[],
    appState: { viewBackgroundColor: typeof background === 'string' ? background : undefined },
  };
}

export function WhiteboardPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { effectiveViewer, loading: authLoading } = useAuth();

  const resource = useAsyncResource(async () => {
    const board = await dataStore.getWhiteboard(effectiveViewer, id);
    if (!board) {
      return null;
    }
    const [topics, pages] = await Promise.all([
      dataStore.getTopics(effectiveViewer),
      board.topicId ? dataStore.getPagesByTopic(effectiveViewer, board.topicId) : Promise.resolve([]),
    ]);
    return { board, topics, pages };
  }, [effectiveViewer?.id, effectiveViewer?.role, id]);

  if (authLoading || (resource.loading && !resource.data) || resource.error || !resource.data) {
    return (
      <PhasePlaceholder
        title="Whiteboard"
        phase={4}
        loading={authLoading || resource.loading}
        error={resource.error}
        unavailable
      />
    );
  }

  // Keyed by id so the canvas (and its autosave state) starts fresh per board.
  return <BoardScreen key={resource.data.board.id} {...resource.data} />;
}

function BoardScreen({ board, topics, pages }: { board: Whiteboard; topics: Topic[]; pages: Page[] }) {
  const { effectiveViewer } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const editable = canEdit(effectiveViewer, board);

  const [title, setTitle] = useState(board.title);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [initialData] = useState(() => ({ ...readScene(board.scene), scrollToContent: true }));

  const apiRef = useRef<ExcalidrawApi | null>(null);
  const timerRef = useRef<number | null>(null);
  const savedSigRef = useRef<string | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const warnedRef = useRef(false);

  const flushRef = useRef(() => {});
  flushRef.current = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    if (!pending) {
      return;
    }
    pendingRef.current = null;
    const scene = {
      elements: pending.elements.filter((element) => !element.isDeleted),
      appState: { viewBackgroundColor: pending.background },
    };
    if (!warnedRef.current && JSON.stringify(scene).length > SCENE_WARN_CHARS) {
      warnedRef.current = true;
      showToast('This board is over 1 MB. Very large boards may not fit in browser storage.', 'info');
    }
    dataStore
      .updateWhiteboard(pending.viewer, board.id, { scene })
      .then(() => {
        savedSigRef.current = pending.sig;
        if (!pendingRef.current) {
          setStatus('saved');
        }
      })
      .catch((err: unknown) => {
        pendingRef.current ??= pending; // keep the unsaved scene so the next change or flush retries it
        setStatus('error');
        showToast(err instanceof Error ? err.message : 'Your last changes could not be saved.', 'error');
      });
  };

  // Flush a pending save when leaving the board or closing the tab.
  useEffect(() => {
    const flush = () => flushRef.current();
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  const handleSceneChange = (
    elements: readonly OrderedExcalidrawElement[],
    appState: { viewBackgroundColor: string },
  ) => {
    if (!editable) {
      return;
    }
    // onChange also fires for selection, scroll and hover; element versions only move on real edits.
    const sig = sceneSig(elements, appState.viewBackgroundColor);
    // Baseline is the saved scene; a board saved without a background takes the canvas default.
    savedSigRef.current ??= sceneSig(
      initialData.elements,
      initialData.appState.viewBackgroundColor ?? appState.viewBackgroundColor,
    );
    if (sig === (pendingRef.current?.sig ?? savedSigRef.current)) {
      return;
    }
    pendingRef.current = { sig, elements, background: appState.viewBackgroundColor, viewer: effectiveViewer };
    setStatus('saving');
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => flushRef.current(), AUTOSAVE_DEBOUNCE_MS);
  };

  const update = async (patch: UpdateWhiteboardPatch, failure: string) => {
    try {
      await dataStore.updateWhiteboard(effectiveViewer, board.id, patch);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : failure, 'error');
      return false;
    }
  };

  const commitTitle = () => {
    if (title.trim() !== board.title) {
      void update({ title }, 'Could not rename whiteboard.');
    }
  };

  const handleShare = async () => {
    if (board.visibility !== 'link' || !board.shareToken) {
      showToast(
        'Set visibility to "Anyone with link" to copy a share link. Full Share dialog arrives in Phase 5.',
        'info',
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/s/${board.shareToken}`);
      showToast('Share link copied to clipboard.', 'success');
    } catch {
      showToast(`Share URL: /s/${board.shareToken}`, 'info');
    }
  };

  const handleExportPng = async () => {
    const api = apiRef.current;
    if (!api) {
      return;
    }
    try {
      const { exportToBlob } = await import('@excalidraw/excalidraw');
      const blob = await exportToBlob({
        elements: api.getSceneElements(),
        appState: { ...api.getAppState(), exportBackground: true },
        files: api.getFiles(),
        mimeType: 'image/png',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${board.title.replace(/[\\/:*?"<>|]+/g, '-')}.png`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not export PNG.', 'error');
    }
  };

  const topic = board.topicId ? topics.find((item) => item.id === board.topicId) : undefined;
  const page = board.pageId ? pages.find((item) => item.id === board.pageId) : undefined;
  const darkCanvas = THEME_OPTIONS.find((option) => option.id === theme)?.polarity !== 'Light';

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <Link to="/boards" className={styles.back} aria-label="All whiteboards">
          <ArrowLeft size={16} aria-hidden="true" />
        </Link>

        {editable ? (
          <>
            <label htmlFor="board-title" className="sr-only">
              Whiteboard title
            </label>
            <input
              id="board-title"
              className={styles.titleInput}
              value={title}
              placeholder="Untitled whiteboard"
              onChange={(event) => setTitle(event.target.value)}
              onBlur={commitTitle}
              onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
            />
            <label htmlFor="board-topic" className="sr-only">
              Linked topic
            </label>
            <select
              id="board-topic"
              className={styles.select}
              value={board.topicId ?? ''}
              onChange={(event) =>
                void update({ topicId: event.target.value || null }, 'Could not update topic.')
              }
            >
              <option value="">No topic</option>
              {topics.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            {board.topicId ? (
              <>
                <label htmlFor="board-page" className="sr-only">
                  Linked page
                </label>
                <select
                  id="board-page"
                  className={styles.select}
                  value={board.pageId ?? ''}
                  onChange={(event) =>
                    void update({ pageId: event.target.value || null }, 'Could not update page.')
                  }
                >
                  <option value="">No page</option>
                  {pages.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </>
            ) : null}
          </>
        ) : (
          <>
            <h1 className={styles.title}>{board.title}</h1>
            {board.topicId ? (
              <span className={styles.meta}>
                {topic ? <Link to={`/topics/${topic.id}`}>{topic.name}</Link> : UNAVAILABLE_ITEM_LABEL}
                {board.pageId ? (
                  <>
                    {' / '}
                    {topic && page ? (
                      <Link to={`/topics/${topic.id}/${page.id}`}>{page.title}</Link>
                    ) : (
                      UNAVAILABLE_ITEM_LABEL
                    )}
                  </>
                ) : null}
              </span>
            ) : null}
          </>
        )}

        <div className={styles.actions}>
          {editable ? (
            <span
              className={`${styles.status} ${status === 'error' ? styles.statusError : ''}`}
              role="status"
              aria-live="polite"
            >
              {status === 'saving' && 'Saving…'}
              {status === 'saved' && 'Saved'}
              {status === 'error' && 'Save failed'}
            </span>
          ) : null}
          <Button size="sm" variant="secondary" onClick={() => void handleExportPng()}>
            <Download size={14} aria-hidden="true" />
            <span>Export PNG</span>
          </Button>
          {editable ? (
            <>
              <VisibilitySelect
                id="board-visibility"
                value={board.visibility}
                ariaLabel="Whiteboard visibility"
                onChange={(next) => void update({ visibility: next }, 'Could not update visibility.')}
              />
              <Button size="sm" variant="secondary" onClick={() => void handleShare()}>
                <Share2 size={14} aria-hidden="true" />
                <span>Share</span>
              </Button>
            </>
          ) : (
            <VisibilityBadge visibility={board.visibility} />
          )}
        </div>
      </header>

      <div className={styles.canvasArea}>
        <Suspense
          fallback={
            <div className={styles.canvasLoading} role="status">
              Loading canvas…
            </div>
          }
        >
          <WhiteboardCanvas
            initialData={initialData}
            excalidrawAPI={(api) => {
              apiRef.current = api;
            }}
            onChange={handleSceneChange}
            viewModeEnabled={!editable}
            theme={darkCanvas ? 'dark' : 'light'}
            name={board.title}
          />
        </Suspense>
      </div>
    </div>
  );
}
