export type Visibility = 'private' | 'link';
export type ThemeMode = 'cyber-lab' | 'terminal' | 'blueprint';

export type TopicIconKey =
  | 'network'
  | 'radar'
  | 'shield'
  | 'lock'
  | 'terminal'
  | 'database';

/** The Owner, the only account. */
export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Base {
  id: string;
  ownerId: string;
  visibility: Visibility;
  shareToken?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Topic extends Base {
  name: string;
  description: string;
  color: string;
  icon?: TopicIconKey;
  order: number;
}

/** Pages are shared only through their topic's link, so they have no token of their own. */
export interface Page extends Omit<Base, 'shareToken'> {
  topicId: string;
  title: string;
  contentMd: string;
  order: number;
}

/** Notes are never shared: no visibility, no share token. */
/** Where an inline note sits in its page's text: the quoted text and the text just around it. */
export interface NoteAnchor {
  quote: string;
  prefix: string;
  suffix: string;
}

export interface Note extends Omit<Base, 'visibility' | 'shareToken'> {
  title: string;
  contentMd: string;
  tags: string[];
  topicId?: string;
  pageId?: string;
  /** Only meaningful with pageId; the page Markdown itself never changes. */
  anchor?: NoteAnchor;
}

export interface Snippet extends Base {
  title: string;
  language: string;
  code: string;
  description: string;
  tags: string[];
  topicId?: string;
}

export interface Whiteboard extends Base {
  title: string;
  scene: unknown;
  topicId?: string;
  pageId?: string;
}

export interface Progress {
  userId: string;
  pageId: string;
  completedAt: string;
}

/**
 * Effective viewer passed to permissions and DataStore queries.
 * null represents an anonymous viewer (e.g. /s/:shareToken).
 */
export type Viewer = User | null;

export interface SessionState {
  userId: string | null;
}

export interface DataEnvelope {
  schemaVersion: number;
  users: User[];
  topics: Topic[];
  pages: Page[];
  notes: Note[];
  snippets: Snippet[];
  whiteboards: Whiteboard[];
  progress: Progress[];
}

export interface TopicProgressSummary {
  topic: Topic;
  totalPages: number;
  completedPages: number;
  currentPage: Page | null;
  currentPageNumber: number;
}

// What a share link returns: the get_shared / get_shared_board JSON (display fields only).
interface SharedSnippetFields {
  title: string;
  language: string;
  code: string;
  description: string;
  tags: string[];
  updatedAt: string;
}

export interface SharedBoard {
  title: string;
  scene: unknown;
  updatedAt: string;
}

export interface SharedTopicView {
  kind: 'topic';
  topic: { name: string; description: string; color: string; icon: TopicIconKey | null; updatedAt: string };
  pages: Array<{ id: string; title: string; contentMd: string; order: number; updatedAt: string }>;
  snippets: Array<SharedSnippetFields & { id: string }>;
  /** pageId is set only when that page is listed in `pages`. */
  boards: Array<{ id: string; title: string; pageId: string | null; updatedAt: string }>;
}

export type SharedView =
  | SharedTopicView
  | { kind: 'snippet'; snippet: SharedSnippetFields }
  | { kind: 'whiteboard'; board: SharedBoard };

export type SearchResultType = 'topic' | 'page' | 'note' | 'snippet' | 'whiteboard';

export interface SearchResult {
  id: string;
  type: SearchResultType;
  title: string;
  subtitle?: string;
  href: string;
  visibility?: Visibility; // notes have none
  updatedAt: string;
  excerpt?: string; // matches between \u0002 and \u0003
  partial?: boolean; // substring match, listed below full-text matches
}

export const TOPIC_COLOR_PALETTE: ReadonlyArray<{ label: string; value: string }> = [
  { label: 'Teal', value: '#14B8A6' },
  { label: 'Amber', value: '#D97706' },
  { label: 'Crimson', value: '#DC2626' },
  { label: 'Violet', value: '#7C3AED' },
  { label: 'Cobalt', value: '#2563EB' },
];

export const TOPIC_ICON_OPTIONS: ReadonlyArray<{ key: TopicIconKey; label: string }> = [
  { key: 'network', label: 'Network' },
  { key: 'radar', label: 'Radar' },
  { key: 'shield', label: 'Shield' },
  { key: 'lock', label: 'Lock' },
  { key: 'terminal', label: 'Terminal' },
  { key: 'database', label: 'Database' },
];

export interface ThemeMeta {
  id: ThemeMode;
  name: string;
  shortLabel: string;
  polarity: 'Dark' | 'Light';
  description: string;
  swatches: readonly [string, string, string];
}

export const THEME_OPTIONS: ReadonlyArray<ThemeMeta> = [
  {
    id: 'cyber-lab',
    name: 'Cyber Lab',
    shortLabel: 'Lab',
    polarity: 'Dark',
    description: 'Deep obsidian-slate canvas, subtle dot-grid, and calm phosphor teal accents.',
    swatches: ['#0B1017', '#131B26', '#14B8A6'],
  },
  {
    id: 'terminal',
    name: 'Hacker Terminal',
    shortLabel: 'Term',
    polarity: 'Dark',
    description: 'Matte charcoal wireframe surfaces, phosphor lime accents, and segmented progress tracks.',
    swatches: ['#0A0D0C', '#121815', '#4ADE80'],
  },
  {
    id: 'blueprint',
    name: 'Cyber Blueprint',
    shortLabel: 'Light',
    polarity: 'Light',
    description: 'Crisp engineering dot-grid daylight theme with tactile borders and electric teal.',
    swatches: ['#F3F6FA', '#FFFFFF', '#0D9488'],
  },
];
