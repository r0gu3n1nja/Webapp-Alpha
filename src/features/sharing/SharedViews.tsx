import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { lazy, Suspense, useMemo } from 'react';
import { Link, NavLink, useParams } from 'react-router-dom';
import { CodeBlock } from '../../components/CodeBlock';
import type { EmbedSource } from '../../components/ItemEmbed';
import { MarkdownRenderer } from '../../components/MarkdownRenderer';
import { PhasePlaceholder } from '../../components/PhasePlaceholder';
import { TopicIcon } from '../../components/TopicIcon';
import { useTheme } from '../../context/ThemeContext';
import { batchMediaUrls } from '../../data/media';
import { dataStore } from '../../data/store';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import type { InternalLinkResolver } from '../../hooks/useInternalLinkResolver';
import type { SharedBoard, SharedTopicView, SharedView } from '../../types/models';
import { THEME_OPTIONS } from '../../types/models';
import { resolveSharedHref } from '../../utils/internalLinks';
import { readScene } from '../whiteboards/sceneAutosave';
import styles from './SharedViews.module.css';

const WhiteboardCanvas = lazy(() =>
  import('../whiteboards/WhiteboardCanvas').then((m) => ({ default: m.WhiteboardCanvas })),
);

interface ViewProps {
  view: SharedView;
  token: string;
}

type SharedSnippet = Extract<SharedView, { kind: 'snippet' }>['snippet'];

export function NotAvailable() {
  return <PhasePlaceholder title="Not available" phase={5} unavailable showHomeLink={false} />;
}

function useSharedResolver(view: SharedView, token: string): InternalLinkResolver {
  return useMemo(() => (href: string) => resolveSharedHref(href, view, token), [view, token]);
}

/** Embeds come only from the bundle: its snippets, and scenes of its boards via getSharedBoard. */
function useSharedEmbeds(view: SharedView, token: string): EmbedSource {
  return useMemo(
    () => ({
      live: false,
      snippet: async (id) => (view.kind === 'topic' ? view.snippets.find((snippet) => snippet.id === id) ?? null : null),
      board: async (id) => (view.kind === 'topic' && view.boards.some((board) => board.id === id) ? dataStore.getSharedBoard(token, id) : null),
    }),
    [view, token],
  );
}

/** Images in shared content: Storage signs only those that something currently shared references. */
function useSharedMedia() {
  return useMemo(() => batchMediaUrls((names) => dataStore.getSharedMediaUrls(names)), []);
}

const base = (token: string) => `/s/${encodeURIComponent(token)}`;

/** /s/:token — the topic overview, or the single snippet or board the token opens. */
export function SharedHome({ view, token }: ViewProps) {
  if (view.kind === 'snippet') {
    return <SnippetBody snippet={view.snippet} view={view} token={token} />;
  }
  if (view.kind === 'whiteboard') {
    return <BoardBody board={view.board} />;
  }
  return <TopicOverview view={view} token={token} />;
}

function TopicOverview({ view, token }: { view: SharedTopicView; token: string }) {
  const { topic, pages, snippets, boards } = view;
  const pageTitle = (id: string | null) => pages.find((page) => page.id === id)?.title;
  return (
    <div className={styles.stack}>
      <header className={styles.hero}>
        <span className={styles.topicIcon} style={{ color: topic.color }}>
          <TopicIcon icon={topic.icon ?? undefined} topicName={topic.name} size={22} />
        </span>
        <div>
          <h1 className={styles.title}>{topic.name}</h1>
          {topic.description && <p className={styles.description}>{topic.description}</p>}
        </div>
      </header>

      <section aria-labelledby="shared-pages">
        <h2 id="shared-pages" className={styles.sectionTitle}>Pages</h2>
        {pages.length === 0 ? (
          <p className={styles.muted}>No pages are shared yet.</p>
        ) : (
          <ol className={styles.list}>
            {pages.map((page) => (
              <li key={page.id}>
                <Link to={`${base(token)}/pages/${page.id}`} className={styles.itemLink}>
                  {page.title}
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>

      {snippets.length > 0 && (
        <section aria-labelledby="shared-snippets">
          <h2 id="shared-snippets" className={styles.sectionTitle}>Snippets</h2>
          <ul className={styles.list}>
            {snippets.map((snippet) => (
              <li key={snippet.id}>
                <Link to={`${base(token)}/snippets/${snippet.id}`} className={styles.itemLink}>
                  {snippet.title}
                </Link>
                <span className={styles.meta}>{snippet.language}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {boards.length > 0 && (
        <section aria-labelledby="shared-boards">
          <h2 id="shared-boards" className={styles.sectionTitle}>Boards</h2>
          <ul className={styles.list}>
            {boards.map((board) => (
              <li key={board.id}>
                <Link to={`${base(token)}/boards/${board.id}`} className={styles.itemLink}>
                  {board.title}
                </Link>
                {board.pageId && (
                  <Link to={`${base(token)}/pages/${board.pageId}`} className={styles.meta}>
                    {pageTitle(board.pageId)}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** /s/:token/pages/:id — a read-only page with the page list and prev/next. */
export function SharedPageRoute({ view, token }: ViewProps) {
  const { id } = useParams<{ id: string }>();
  const resolve = useSharedResolver(view, token);
  const embeds = useSharedEmbeds(view, token);
  const media = useSharedMedia();
  const index = view.kind === 'topic' ? view.pages.findIndex((page) => page.id === id) : -1;
  if (view.kind !== 'topic' || index < 0) {
    return <NotAvailable />;
  }
  const page = view.pages[index];
  const prev = view.pages[index - 1];
  const next = view.pages[index + 1];

  return (
    <div className={styles.reader}>
      <nav className={styles.pageNav} aria-label="Pages">
        <Link to={base(token)} className={styles.topicLink}>
          {view.topic.name}
        </Link>
        <ol className={styles.list}>
          {view.pages.map((item) => (
            <li key={item.id}>
              <NavLink to={`${base(token)}/pages/${item.id}`} className={styles.itemLink}>
                {item.title}
              </NavLink>
            </li>
          ))}
        </ol>
      </nav>

      <article className={styles.stack}>
        <h1 className={styles.title}>{page.title}</h1>
        <MarkdownRenderer content={page.contentMd} resolveInternalLink={resolve} embedSource={embeds} mediaSource={media} />
        <nav className={styles.prevNext} aria-label="Previous and next page">
          {prev ? (
            <Link to={`${base(token)}/pages/${prev.id}`} className={styles.itemLink}>
              <ChevronLeft size={14} aria-hidden="true" /> {prev.title}
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link to={`${base(token)}/pages/${next.id}`} className={styles.itemLink}>
              {next.title} <ChevronRight size={14} aria-hidden="true" />
            </Link>
          )}
        </nav>
      </article>
    </div>
  );
}

/** /s/:token/snippets/:id — a snippet of the shared topic. */
export function SharedSnippetRoute({ view, token }: ViewProps) {
  const { id } = useParams<{ id: string }>();
  const snippet = view.kind === 'topic' ? view.snippets.find((item) => item.id === id) : undefined;
  return snippet ? <SnippetBody snippet={snippet} view={view} token={token} /> : <NotAvailable />;
}

function SnippetBody({ snippet, view, token }: ViewProps & { snippet: SharedSnippet }) {
  const resolve = useSharedResolver(view, token);
  const embeds = useSharedEmbeds(view, token);
  const media = useSharedMedia();
  return (
    <article className={styles.stack}>
      <h1 className={styles.title}>{snippet.title}</h1>
      {snippet.tags.length > 0 && <p className={styles.meta}>{snippet.tags.map((tag) => `#${tag}`).join(' ')}</p>}
      <CodeBlock code={snippet.code} language={snippet.language} />
      {snippet.description.trim() && <MarkdownRenderer content={snippet.description} resolveInternalLink={resolve} embedSource={embeds} mediaSource={media} />}
    </article>
  );
}

/** /s/:token/boards/:id — a board of the shared topic; its scene is fetched on its own. */
export function SharedBoardRoute({ view, token }: ViewProps) {
  const { id = '' } = useParams<{ id: string }>();
  const listed = view.kind === 'topic' && view.boards.some((board) => board.id === id);
  const resource = useAsyncResource(
    () => (listed ? dataStore.getSharedBoard(token, id) : Promise.resolve(null)),
    [token, id, listed],
    false,
  );
  if (resource.loading || resource.error) {
    return <PhasePlaceholder title="Not available" phase={5} loading={resource.loading} error={resource.error} showHomeLink={false} />;
  }
  return resource.data ? <BoardBody board={resource.data} /> : <NotAvailable />;
}

function BoardBody({ board }: { board: SharedBoard }) {
  const { theme } = useTheme();
  const darkCanvas = THEME_OPTIONS.find((option) => option.id === theme)?.polarity !== 'Light';
  const initialData = useMemo(() => ({ ...readScene<OrderedExcalidrawElement>(board.scene), scrollToContent: true }), [board.scene]);
  return (
    <article className={styles.boardPage}>
      <h1 className={styles.title}>{board.title}</h1>
      <div className={styles.canvasArea}>
        <Suspense fallback={<div className={styles.muted} role="status">Loading canvas…</div>}>
          <WhiteboardCanvas
            initialData={initialData}
            viewModeEnabled
            theme={darkCanvas ? 'dark' : 'light'}
            name={board.title}
          />
        </Suspense>
      </div>
    </article>
  );
}
