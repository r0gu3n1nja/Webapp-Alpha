import type { Backup, DataEnvelope } from '../types/models';
import { TOPIC_ICON_OPTIONS } from '../types/models';
import { migrateEnvelope } from './envelope';
import { htmlSourceProblem, isStorableText } from './htmlDocuments';

export type ImportTable = 'topics' | 'pages' | 'notes' | 'snippets' | 'whiteboards' | 'progress';
export type ImportCounts = Record<ImportTable, { sent: number; added: number }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLOR = /^#[0-9A-Fa-f]{6}$/;
const ICONS = new Set<string>(TOPIC_ICON_OPTIONS.map((option) => option.key));
const MAX_PROBLEMS = 20;

const isText = (value: unknown) => typeof value === 'string';
const isTags = (value: unknown) => Array.isArray(value) && value.every(isText);

/**
 * Checks a local backup against the database constraints before anything is written,
 * so an import never stops halfway on bad data. Returns readable problems (empty = OK).
 */
export function validateBackup(data: DataEnvelope & Partial<Backup>): string[] {
  const problems: string[] = [];
  const add = (message: string) => {
    if (problems.length < MAX_PROBLEMS) problems.push(message);
  };
  const topicIds = new Set(data.topics.map((t) => t.id));
  const pageTopic = new Map(data.pages.map((p) => [p.id, p.topicId]));

  const common = (kind: string, item: { id: unknown; createdAt: unknown; updatedAt: unknown }) => {
    if (!isText(item.id) || !UUID.test(item.id as string)) add(`${kind} ${String(item.id)}: id is not a UUID`);
    if (!isText(item.createdAt) || !isText(item.updatedAt)) add(`${kind} ${String(item.id)}: missing timestamps`);
  };
  // A note or board may name a page only inside its own topic (database foreign key).
  const links = (kind: string, id: string, topicId?: string, pageId?: string) => {
    if (topicId && !topicIds.has(topicId)) add(`${kind} ${id}: linked topic ${topicId} is not in the file`);
    if (pageId && !pageTopic.has(pageId)) add(`${kind} ${id}: linked page ${pageId} is not in the file`);
    if (pageId && topicId && pageTopic.has(pageId) && pageTopic.get(pageId) !== topicId) {
      add(`${kind} ${id}: linked page belongs to another topic`);
    }
  };

  for (const t of data.topics) {
    common('Topic', t);
    if (!isText(t.name) || !isText(t.description)) add(`Topic ${t.id}: name or description missing`);
    if (!COLOR.test(String(t.color))) add(`Topic ${t.id}: colour ${String(t.color)} is not #RRGGBB`);
    if (t.icon !== undefined && !ICONS.has(t.icon)) add(`Topic ${t.id}: unknown icon ${String(t.icon)}`);
    if (typeof t.order !== 'number') add(`Topic ${t.id}: order missing`);
  }
  for (const p of data.pages) {
    common('Page', p);
    if (!topicIds.has(p.topicId)) add(`Page ${p.id}: its topic ${p.topicId} is not in the file`);
    if (!isText(p.title) || !isText(p.contentMd)) add(`Page ${p.id}: title or content missing`);
    if (typeof p.order !== 'number') add(`Page ${p.id}: order missing`);
    if (p.format === 'html') {
      const problem = htmlSourceProblem(data.htmlSources?.[p.id]);
      if (problem) add(`Page ${p.id}: ${problem}`);
      if (![p.title, p.contentMd].every(isStorableText)) add(`Page ${p.id}: its title or search text contains a broken character`);
    }
  }
  for (const n of data.notes) {
    common('Note', n);
    if (!isText(n.title) || !isText(n.contentMd) || !isTags(n.tags)) add(`Note ${n.id}: title, content or tags missing`);
    links('Note', n.id, n.topicId, n.pageId);
  }
  for (const s of data.snippets) {
    common('Snippet', s);
    if (![s.title, s.language, s.code, s.description].every(isText) || !isTags(s.tags)) {
      add(`Snippet ${s.id}: a text field or tags missing`);
    }
    links('Snippet', s.id, s.topicId);
  }
  for (const b of data.whiteboards) {
    common('Board', b);
    if (!isText(b.title)) add(`Board ${b.id}: title missing`);
    links('Board', b.id, b.topicId, b.pageId);
  }
  for (const entry of data.progress) {
    if (!pageTopic.has(entry.pageId)) add(`Progress: page ${entry.pageId} is not in the file`);
  }
  return problems;
}

/** Reads the text of a `learning_hub_data` backup (schema v1 or v2) or an export and validates it. */
export function parseBackup(text: string): Backup {
  let data: Backup;
  try {
    const raw = JSON.parse(text) as Partial<Backup> | null;
    const sources = raw?.htmlSources;
    // Files from before HTML documents have none; a malformed value fails below when a page needs it.
    data = { ...migrateEnvelope(raw), htmlSources: typeof sources === 'object' && sources !== null ? sources : {} };
  } catch (err) {
    throw new Error(`This file is not a Learning Hub backup (${err instanceof Error ? err.message : 'unreadable'}).`);
  }
  const problems = validateBackup(data);
  if (problems.length > 0) {
    throw new Error(`Nothing was imported. Fix these first: ${problems.join('; ')}`);
  }
  return data;
}
