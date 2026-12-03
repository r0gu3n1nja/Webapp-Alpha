import type { DataEnvelope, SessionState, ThemeMode, Visibility } from '../types/models';
import { isNoteAnchor } from './noteSnippetMutations';
import { CURRENT_SCHEMA_VERSION, createSeedData } from './seed';

export const DATA_STORAGE_KEY = 'learning_hub_data';
export const SESSION_STORAGE_KEY = 'learning_hub_session';
export const PREFS_STORAGE_KEY = 'learning_hub_prefs';
export const DATA_BACKUP_STORAGE_KEY = 'learning_hub_data_backup';
export const DRAFTS_STORAGE_KEY = 'learning_hub_drafts';
export const MEDIA_STORAGE_KEY = 'learning_hub_media';

/** Saved data exists but can't be parsed or migrated; the app can't continue without recovery. */
export class StoredDataError extends Error {}

const VALID_THEMES: ReadonlySet<string> = new Set<ThemeMode>([
  'cyber-lab',
  'terminal',
  'blueprint',
]);

type Stored = Record<string, unknown>;

function list(value: unknown): Stored[] {
  return Array.isArray(value) ? value : [];
}

/** v1 → v2 (link-only): 'friends' becomes 'private', and a token survives only on a 'link' item. */
function linkOnly<T>(item: Stored): T {
  const visibility: Visibility = item.visibility === 'link' ? 'link' : 'private';
  const { shareToken, ...rest } = item;
  return { ...rest, visibility, ...(visibility === 'link' && shareToken ? { shareToken } : {}) } as T;
}

/**
 * Migrates older persisted envelopes forward to CURRENT_SCHEMA_VERSION.
 * v2 drops friend accounts, page share tokens and note visibility/tokens.
 */
export function migrateEnvelope(raw: unknown): DataEnvelope {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('Stored Learning Hub data is corrupted.');
  }

  const record = raw as Partial<DataEnvelope>;
  const version = typeof record.schemaVersion === 'number' ? record.schemaVersion : 0;

  if (version <= 0 || version > CURRENT_SCHEMA_VERSION) {
    throw new Error(`Unsupported Learning Hub schema version (${version}).`);
  }

  const stored = raw as Stored;
  const users = list(stored.users)
    .filter((user) => user.role !== 'friend')
    .map(({ role: _role, ...user }) => user);
  const ownerIds = new Set(users.map((user) => user.id));
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    users: users as unknown as DataEnvelope['users'],
    topics: list(stored.topics).map((item) => linkOnly(item)),
    pages: list(stored.pages).map((item) => {
      const { shareToken: _token, ...page } = linkOnly<Stored>(item);
      return page as unknown as DataEnvelope['pages'][number];
    }),
    notes: list(stored.notes).map((item) => {
      const { visibility: _visibility, shareToken: _token, anchor, ...note } = item;
      if (isNoteAnchor(anchor)) note.anchor = anchor; // a malformed anchor is dropped, the note kept
      return note as unknown as DataEnvelope['notes'][number];
    }),
    snippets: list(stored.snippets).map((item) => linkOnly(item)),
    whiteboards: list(stored.whiteboards).map((item) => linkOnly(item)),
    // Friends' own progress goes with their accounts.
    progress: list(stored.progress).filter((entry) => ownerIds.has(entry.userId)) as unknown as DataEnvelope['progress'],
  };
}

/**
 * Reads the persisted data envelope. Seeds ONLY when the key is absent (null),
 * so an intentionally emptied workspace is never overwritten with demo data.
 */
export function readEnvelope(): DataEnvelope {
  const raw = window.localStorage.getItem(DATA_STORAGE_KEY);
  if (raw === null) {
    const seeded = createSeedData();
    writeEnvelope(seeded);
    return seeded;
  }

  let parsed: unknown;
  let migrated: DataEnvelope;
  try {
    parsed = JSON.parse(raw);
    migrated = migrateEnvelope(parsed);
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'unknown error';
    throw new StoredDataError(`Saved Learning Hub data could not be read (${reason}).`);
  }
  if (migrated.schemaVersion !== (parsed as Partial<DataEnvelope>).schemaVersion) {
    writeEnvelope(migrated);
  }
  return migrated;
}

/**
 * Keeps the unreadable value under DATA_BACKUP_STORAGE_KEY so nothing is destroyed,
 * then starts again from demo data.
 */
export function backUpAndReseed(): void {
  const raw = window.localStorage.getItem(DATA_STORAGE_KEY);
  if (raw !== null) {
    window.localStorage.setItem(DATA_BACKUP_STORAGE_KEY, raw);
  }
  writeEnvelope(createSeedData());
}

export function writeEnvelope(envelope: DataEnvelope): void {
  window.localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(envelope));
}

export function readSessionStorage(): SessionState | null {
  const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
  if (raw === null) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return null;
    }
    const candidate = parsed as Partial<SessionState>;
    return { userId: typeof candidate.userId === 'string' ? candidate.userId : null };
  } catch {
    return null;
  }
}

export function writeSessionStorage(session: SessionState): void {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

/** Device preferences in one key; each write merges so theme, sidebar and notes drawer state never overwrite each other. */
function readPrefs(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(PREFS_STORAGE_KEY) ?? '{}');
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writePrefs(patch: Record<string, unknown>): void {
  window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ ...readPrefs(), ...patch }));
}

export function readThemePreference(): ThemeMode {
  const { theme } = readPrefs();
  return typeof theme === 'string' && VALID_THEMES.has(theme) ? (theme as ThemeMode) : 'cyber-lab';
}

export function writeThemePreference(theme: ThemeMode): void {
  writePrefs({ theme });
}

export function readSidebarCollapsed(): boolean {
  return readPrefs().sidebarCollapsed === true;
}

export function writeSidebarCollapsed(sidebarCollapsed: boolean): void {
  writePrefs({ sidebarCollapsed });
}

export function readNotesDrawerOpen(): boolean {
  return readPrefs().notesDrawerOpen === true;
}

export function writeNotesDrawerOpen(notesDrawerOpen: boolean): void {
  writePrefs({ notesDrawerOpen });
}

/** Unsaved edits kept synchronously so a tab closed mid-save loses nothing (M6). */
export interface DraftBackup {
  value: unknown;
  /** updatedAt of the stored record the draft was made from. */
  baseUpdatedAt: string;
}

function readDrafts(): Record<string, DraftBackup> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(DRAFTS_STORAGE_KEY) ?? '{}');
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, DraftBackup>) : {};
  } catch {
    return {};
  }
}

export function readDraft(key: string): DraftBackup | null {
  return readDrafts()[key] ?? null;
}

/** null clears. A draft that does not fit in storage is skipped: the save itself still runs. */
export function writeDraft(key: string, draft: DraftBackup | null): void {
  const drafts = readDrafts();
  if (draft) {
    drafts[key] = draft;
  } else if (key in drafts) {
    delete drafts[key];
  } else {
    return;
  }
  try {
    window.localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
  } catch {
    // shortcut: over quota (very large boards) means no backup for this save; upgrade to IndexedDB if that matters.
  }
}

/** Local demo images: name → { dataUrl, size, createdAt }. Unreadable data reads as empty. */
export interface LocalMediaEntry {
  dataUrl: string;
  size: number;
  createdAt: string;
}

export function readLocalMedia(): Record<string, LocalMediaEntry> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(MEDIA_STORAGE_KEY) ?? '{}');
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, LocalMediaEntry>) : {};
  } catch {
    return {};
  }
}

/** Throws when the browser's storage is full; the caller reports it. */
export function writeLocalMedia(media: Record<string, LocalMediaEntry>): void {
  window.localStorage.setItem(MEDIA_STORAGE_KEY, JSON.stringify(media));
}
