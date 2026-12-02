import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { ArrowLeft, Download, Share2, X } from 'lucide-react';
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
import { saveWithDraft, takeDraft } from '../../data/drafts';
import { dataStore } from '../../data/store';
import type { UpdateWhiteboardPatch } from '../../data/whiteboardMutations';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { THEME_OPTIONS } from '../../types/models';
import type { Page, Topic, Whiteboard } from '../../types/models';
import { onPageHide } from '../../utils/pageHide';
import { UNAVAILABLE_ITEM_LABEL } from '../../utils/unavailableItem';
import { createSceneAutosave, readScene } from './sceneAutosave';
import type { SaveStatus } from './sceneAutosave';
import type { ExcalidrawApi } from './WhiteboardCanvas';
import styles from './WhiteboardPage.module.css';

const WhiteboardCanvas = lazy(() =>
  import('./WhiteboardCanvas').then((m) => ({ default: m.WhiteboardCanvas })),
);

/** The /boards/:id screen; with boardId + onClose, the same board over another page (editor "New board"). */
export function WhiteboardPage({ boardId, onClose }: { boardId?: string; onClose?: () => void }) {
  const params = useParams<{ id: string }>();
  const id = boardId ?? params.id ?? '';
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
  }, [effectiveViewer?.id, id]);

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
  return <BoardScreen key={resource.data.board.id} {...resource.data} onClose={onClose} />;
}

function BoardScreen({ board, topics, pages, onClose }: { board: Whiteboard; topics: Topic[]; pages: Page[]; onClose?: () => void }) {
  const { effectiveViewer } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const editable = canEdit(effectiveViewer, board);

  const [title, setTitle] = useState(board.title);
  const [status, setStatus] = useState<SaveStatus>('saved');
  // updatedAt of the stored board our edits build on; drafts made from an older one are stale.
  const baseRef = useRef(board.updatedAt);
  if (Date.parse(board.updatedAt) > Date.parse(baseRef.current)) {
    baseRef.current = board.updatedAt;
  }
  // A scene whose save never finished (tab closed mid-save, or the save failed) comes back.
  const [restored] = useState(() => (editable ? takeDraft<unknown>(`board:${board.id}`, board.updatedAt) : null));
  const [initialData] = useState(() => ({
    ...readScene<OrderedExcalidrawElement>(restored ?? board.scene),
    scrollToContent: true,
  }));

  const apiRef = useRef<ExcalidrawApi | null>(null);
  const [autosave] = useState(() => {
    // Compared against the stored scene, so a restored draft counts as unsaved and is saved.
    const stored = readScene<OrderedExcalidrawElement>(board.scene);
    return createSceneAutosave<OrderedExcalidrawElement>({
      savedElements: stored.elements,
      savedBackground: stored.appState.viewBackgroundColor,
      save: (scene, viewer) =>
        saveWithDraft(`board:${board.id}`, scene, baseRef.current, () =>
          dataStore.updateWhiteboard(viewer, board.id, { scene }),
        ).then((saved) => {
          baseRef.current = saved.updatedAt;
        }),
      onStatus: setStatus,
      onError: (err) =>
        showToast(err instanceof Error ? err.message : 'Your last changes could not be saved.', 'error'),
      onLargeScene: () =>
        showToast('This board is over 1 MB. Very large boards may not fit in browser storage.', 'info'),
    });
  });

  useEffect(() => {
    if (restored) {
      showToast('Restored unsaved changes from your last visit.', 'info');
    }
  }, [restored, showToast]);

  // Flush a pending save when leaving the board, or when the page is hidden or closed.
  useEffect(() => {
    const stopListening = onPageHide(autosave.flush);
    return () => {
      stopListening();
      autosave.flush();
    };
  }, [autosave]);

  const update = async (patch: UpdateWhiteboardPatch, failure: string) => {
    try {
      baseRef.current = (await dataStore.updateWhiteboard(effectiveViewer, board.id, patch)).updatedAt;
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
        {onClose ? (
          <button type="button" className={styles.back} onClick={onClose} aria-label="Close whiteboard">
            <X size={16} aria-hidden="true" />
          </button>
        ) : (
          <Link to="/boards" className={styles.back} aria-label="All whiteboards">
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
        )}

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
            onChange={(elements, appState) => {
              if (editable) {
                autosave.change(elements, appState.viewBackgroundColor, effectiveViewer);
              }
            }}
            viewModeEnabled={!editable}
            theme={darkCanvas ? 'dark' : 'light'}
            name={board.title}
          />
        </Suspense>
      </div>
    </div>
  );
}
