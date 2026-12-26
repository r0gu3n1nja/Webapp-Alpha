import { CheckCircle2, ChevronDown, Circle, Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getEffectivePageVisibility } from '../../auth/permissions';
import { VisibilityBadge } from '../../components/VisibilityBadge';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import type { Page, Topic, Viewer } from '../../types/models';
import styles from './PageSwitcher.module.css';

interface PageSwitcherProps {
  topic: Topic;
  pages: Page[];
  currentPageId: string;
  completedPageIds: ReadonlySet<string>;
  viewer: Viewer;
  /** Shows "+ New page". */
  canCreate: boolean;
}

const HOVER_OPEN_MS = 200;
const HOVER_CLOSE_MS = 250;

/**
 * The topic crumb on a page: a mouse hover opens the page list, a click or tap pins it.
 * Disclosure pattern (button + list of links); Esc closes and returns focus to the button.
 */
export function PageSwitcher({
  topic,
  pages,
  currentPageId,
  completedPageIds,
  viewer,
  canCreate,
}: PageSwitcherProps) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const currentRef = useRef<HTMLAnchorElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  // 'hover' closes when the pointer leaves; 'pinned' stays until Esc, an outside click or a choice.
  const [mode, setMode] = useState<'closed' | 'hover' | 'pinned'>('closed');
  const [creating, setCreating] = useState(false);
  const open = mode !== 'closed';

  const schedule = (next: 'closed' | 'hover', delay: number) => {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      // Keyboard focus inside the list keeps it open when the pointer drifts away.
      if (next === 'closed' && rootRef.current?.contains(document.activeElement)) {
        return;
      }
      setMode((m) => (m === 'pinned' ? m : next));
    }, delay);
  };

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  // Picking a page (or creating one) navigates; the list closes with it.
  useEffect(() => setMode('closed'), [currentPageId]);

  useEffect(() => {
    if (mode !== 'pinned') {
      return;
    }
    currentRef.current?.focus();
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setMode('closed');
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [mode]);

  const handleNewPage = async () => {
    try {
      setCreating(true);
      const created = await dataStore.createPage(viewer, { topicId: topic.id, title: 'Untitled page' });
      navigate(`/topics/${topic.id}/${created.id}?edit=1`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create page.', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      ref={rootRef}
      className={styles.root}
      onPointerEnter={(event) => event.pointerType === 'mouse' && schedule('hover', HOVER_OPEN_MS)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && schedule('closed', HOVER_CLOSE_MS)}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setMode('closed');
          buttonRef.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setMode('closed');
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          window.clearTimeout(timerRef.current);
          setMode((m) => (m === 'pinned' ? 'closed' : 'pinned'));
        }}
      >
        <span className={styles.triggerName}>{topic.name}</span>
        <ChevronDown size={13} aria-hidden="true" />
        <span className="sr-only">pages</span>
      </button>

      {open ? (
        <div id={panelId} className={styles.panel}>
          <div className={styles.header}>
            <Link to={`/topics/${topic.id}`} className={styles.overviewLink}>
              Topic overview
            </Link>
            <span className={`${styles.count} tabular-nums`}>
              {pages.length} {pages.length === 1 ? 'page' : 'pages'}
            </span>
          </div>

          <ol className={styles.list} aria-label={`${topic.name} pages`}>
            {pages.map((page, index) => {
              const active = page.id === currentPageId;
              const completed = completedPageIds.has(page.id);
              return (
                <li key={page.id}>
                  <Link
                    ref={active ? currentRef : undefined}
                    to={`/topics/${topic.id}/${page.id}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMode('closed')}
                    className={`${styles.item} ${active ? styles.itemActive : ''}`}
                  >
                    <span className={`${styles.index} tabular-nums`}>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className={styles.title}>{page.title}</span>
                    {page.format === 'html' ? null : (
                      <span className={completed ? styles.checkDone : styles.checkTodo}>
                        {completed ? (
                          <CheckCircle2 size={14} aria-hidden="true" />
                        ) : (
                          <Circle size={14} aria-hidden="true" />
                        )}
                        <span className="sr-only">{completed ? 'Completed' : 'Not completed'}</span>
                      </span>
                    )}
                    <VisibilityBadge visibility={getEffectivePageVisibility(page, topic)} compact />
                  </Link>
                </li>
              );
            })}
          </ol>

          {canCreate ? (
            <button
              type="button"
              className={styles.newPage}
              onClick={() => void handleNewPage()}
              disabled={creating}
            >
              <Plus size={14} aria-hidden="true" />
              <span>{creating ? 'Creating…' : 'New page'}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
