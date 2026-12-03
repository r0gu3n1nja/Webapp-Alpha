import type { User } from '../types/models';
import type { DataStore } from './store';

// Items and queries both stores must answer alike (local: search.test.ts; Supabase: supabaseStore.test.ts).
// Assertions look only at these items' ids, so other data in the database doesn't matter.

export interface ParityIds {
  topic: string;
  basics: string;
  percent: string;
  note: string;
  snippet: string;
  board: string;
}

export async function createParityItems(store: DataStore, owner: User, run: string): Promise<ParityIds> {
  const topic = await store.createTopic(owner, {
    name: `${run} Parity`,
    description: 'Searching zebrafish logs',
    color: '#14B8A6',
    visibility: 'link',
  });
  const basics = await store.createPage(owner, {
    topicId: topic.id,
    title: 'Search basics',
    contentMd: `Set the sourcetype first.\n\nThen run \`| tstats count\` on index=main. See [hidden words](/topics/${topic.id}).`,
  });
  const percent = await store.createPage(owner, { topicId: topic.id, title: 'Percent', contentMd: 'Disk at 100% and a my_var name.' });
  const note = await store.createNote(owner, { title: 'Reading list', contentMd: 'Nothing special.', tags: ['quokka'], topicId: topic.id });
  const snippet = await store.createSnippet(owner, {
    title: 'Count events',
    language: 'spl',
    code: '| tstats count where index=narwhal by host',
    description: 'Fast counts.',
  });
  const board = await store.createWhiteboard(owner, { title: 'Architecture', topicId: topic.id });
  await store.updateWhiteboard(owner, board.id, {
    scene: { elements: [{ type: 'rectangle', id: 'r' }, { type: 'text', id: 't', text: 'Heavy forwarder axolotl' }] },
  });
  return { topic: topic.id, basics: basics.id, percent: percent.id, note: note.id, snippet: snippet.id, board: board.id };
}

export interface ParityCase {
  q: string;
  full: string[]; // fixture ids expected as full-text matches
  partial: string[]; // fixture ids expected as partial matches
}

export function parityCases(ids: ParityIds): ParityCase[] {
  return [
    { q: 'zebrafish', full: [ids.topic], partial: [] },
    { q: 'sourcet', full: [ids.basics], partial: [] }, // prefix
    { q: 'type', full: [], partial: [ids.basics] }, // substring inside "sourcetype"
    { q: 'tstats count', full: [ids.basics, ids.snippet], partial: [] }, // every word
    { q: 'tstats zebrafish', full: [], partial: [] },
    { q: 'axolotl', full: [ids.board], partial: [] }, // board text
    { q: 'quokka', full: [ids.note], partial: [] }, // note tag
    { q: 'narwhal', full: [ids.snippet], partial: [] }, // snippet code
    { q: 'hidden words', full: [ids.basics], partial: [] }, // link text is searched
    { q: ids.topic.slice(0, 8), full: [], partial: [ids.basics] }, // link destination: substring only
    { q: 'k%t', full: [], partial: [] }, // % is literal
    { q: 'k_a', full: [], partial: [] }, // _ is literal ("Disk at" exists)
  ];
}

/** The fixture's ids in results, split by full / partial, sorted. */
export function parityOutcome(results: Array<{ id: string; partial?: boolean }>, ids: ParityIds) {
  const mine = new Set(Object.values(ids));
  const pick = (partial: boolean) =>
    results.filter((r) => mine.has(r.id) && !!r.partial === partial).map((r) => r.id).sort();
  return { full: pick(false), partial: pick(true) };
}
