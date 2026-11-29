import type { DataEnvelope, SessionState, ThemeMode } from '../types/models';
import { CURRENT_SCHEMA_VERSION, createSeedData } from './seed';

export const DATA_STORAGE_KEY = 'learning_hub_data';
export const SESSION_STORAGE_KEY = 'learning_hub_session';
export const PREFS_STORAGE_KEY = 'learning_hub_prefs';
export const DATA_BACKUP_STORAGE_KEY = 'learning_hub_data_backup';

/** Saved data exists but can't be parsed or migrated; the app can't continue without recovery. */
export class StoredDataError extends Error {}

const VALID_THEMES: ReadonlySet<string> = new Set<ThemeMode>([
  'cyber-lab',
  'terminal',
  'blueprint',
]);

/**
 * Migrates older persisted envelopes forward to CURRENT_SCHEMA_VERSION.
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

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    users: Array.isArray(record.users) ? record.users : [],
    friends: Array.isArray(record.friends) ? record.friends : [],
    topics: Array.isArray(record.topics) ? record.topics : [],
    pages: Array.isArray(record.pages) ? record.pages : [],
    notes: Array.isArray(record.notes) ? record.notes : [],
    snippets: Array.isArray(record.snippets) ? record.snippets : [],
    whiteboards: Array.isArray(record.whiteboards) ? record.whiteboards : [],
    progress: Array.isArray(record.progress) ? record.progress : [],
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
    const userId = typeof candidate.userId === 'string' ? candidate.userId : null;
    const viewingAsRole = candidate.viewingAsRole === 'friend' ? 'friend' : 'owner';
    return { userId, viewingAsRole };
  } catch {
    return null;
  }
}

export function writeSessionStorage(session: SessionState): void {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function readThemePreference(): ThemeMode {
  const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
  if (raw === null) {
    return 'cyber-lab';
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as { theme?: unknown }).theme === 'string' &&
      VALID_THEMES.has((parsed as { theme: string }).theme)
    ) {
      return (parsed as { theme: ThemeMode }).theme;
    }
  } catch {
    return 'cyber-lab';
  }
  return 'cyber-lab';
}

export function writeThemePreference(theme: ThemeMode): void {
  window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ theme }));
}
