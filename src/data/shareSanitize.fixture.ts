// Test cases for the share-payload rewrite (S1). Used by the TS unit, sharedView and contract tests;
// supabase/tests/35_share_sanitize.test.sql holds the same text with FIXTURE_IDS, so SQL and TS
// are checked against one expected result. Every piece of link text or link title carries
// "PRIVATE-", because the share payload may contain none of it.

export interface SanitizeIds {
  topic: string;
  keptPage: string;
  privPage: string;
  note: string;
  keptSnippet: string;
  privSnippet: string;
  keptBoard: string;
  privBoard: string;
  otherTopic: string;
  otherPage: string;
  otherSnippet: string;
}

export const FIXTURE_IDS: SanitizeIds = {
  topic: '5a000000-0000-4000-8000-00000000000a',
  keptPage: '5b000000-0000-4000-8000-0000000000a1',
  privPage: '5b000000-0000-4000-8000-0000000000a2',
  note: '5c000000-0000-4000-8000-0000000000a1',
  keptSnippet: '5d000000-0000-4000-8000-0000000000a1',
  privSnippet: '5d000000-0000-4000-8000-0000000000a2',
  keptBoard: '5e000000-0000-4000-8000-0000000000a1',
  privBoard: '5e000000-0000-4000-8000-0000000000a2',
  otherTopic: '5a000000-0000-4000-8000-00000000000b',
  otherPage: '5b000000-0000-4000-8000-0000000000b1',
  otherSnippet: '5d000000-0000-4000-8000-0000000000b1',
};

/** Every link form the rewrite handles, to hidden and to kept targets. */
export function sanitizeCorpus(ids: SanitizeIds): string {
  return [
    'Plain text stays. - [ ] a task stays. [External docs](https://example.com/docs "Docs") stay.',
    `[PRIVATE-1 private page](/topics/${ids.topic}/${ids.privPage})`,
    `[PRIVATE-2 note](/notes/${ids.note} "PRIVATE-2 title")`,
    `[PRIVATE-3 private snippet](</snippets/${ids.privSnippet}>)`,
    `[PRIVATE-4 [nested] \\] escaped](/boards/${ids.privBoard} 'PRIVATE-4 title')`,
    `[PRIVATE-5 page of another topic](/topics/${ids.otherTopic}/${ids.otherPage})`,
    `[PRIVATE-6 snippet of another topic](/snippets/${ids.otherSnippet} (PRIVATE-6 title))`,
    `[PRIVATE-7 the topic itself](/topics/${ids.topic}) and [PRIVATE-7b another topic](/topics/${ids.otherTopic})`,
    `[PRIVATE-8 kept page](/topics/${ids.topic}/${ids.keptPage}#part "PRIVATE-8 title")`,
    `[PRIVATE-9 kept snippet](/snippets/${ids.keptSnippet}) and [PRIVATE-10 kept board](/boards/${ids.keptBoard}?x=1)`,
    'Full [PRIVATE-11 text][PRIVATE-r1], collapsed [PRIVATE-r2][], shortcut [PRIVATE-r3].',
    [
      `[PRIVATE-r1]: /notes/${ids.note} "PRIVATE-r1 title"`,
      `[private-R2]: </topics/${ids.topic}/${ids.privPage}>`,
      `[PRIVATE-r3]: /snippets/${ids.keptSnippet}`,
      '[docs]: https://example.com/more',
    ].join('\n'),
    `[snippet](/snippets/${ids.privSnippet} "embed")`,
    `[snippet](/snippets/${ids.keptSnippet} "embed")`,
    `[whiteboard](/boards/${ids.privBoard} "link")`,
    `[whiteboard](/boards/${ids.keptBoard} "embed")`,
    `[snippet](/snippets/${ids.otherSnippet} "embed")`,
  ].join('\n\n');
}

/** What the share payload must carry for sanitizeCorpus, with pages/snippets/boards kept. */
export function sanitizeExpected(ids: SanitizeIds): string {
  return [
    'Plain text stays. - [ ] a task stays. [External docs](https://example.com/docs "Docs") stay.',
    '[Unavailable item](/topics/unavailable/unavailable)',
    '[Unavailable item](/notes/unavailable)',
    '[Unavailable item](/snippets/unavailable)',
    '[Unavailable item](/boards/unavailable)',
    '[Unavailable item](/topics/unavailable/unavailable)',
    '[Unavailable item](/snippets/unavailable)',
    '[Unavailable item](/topics/unavailable) and [Unavailable item](/topics/unavailable)',
    `[link](/topics/shared/${ids.keptPage})`,
    `[link](/snippets/${ids.keptSnippet}) and [link](/boards/${ids.keptBoard})`,
    'Full [Unavailable item](/notes/unavailable), collapsed [Unavailable item](/topics/unavailable/unavailable), ' +
      `shortcut [link](/snippets/${ids.keptSnippet}).`,
    ['', '', '', '[docs]: https://example.com/more'].join('\n'),
    '[snippet](/snippets/unavailable "embed")',
    `[snippet](/snippets/${ids.keptSnippet} "embed")`,
    '[whiteboard](/boards/unavailable "link")',
    `[whiteboard](/boards/${ids.keptBoard} "embed")`,
    '[snippet](/snippets/unavailable "embed")',
  ].join('\n\n');
}

/** Reference usages: full, collapsed, shortcut; label case, spacing and line breaks; hidden and kept targets. */
export function sanitizeReferenceCases(ids: SanitizeIds): string {
  return [
    'Full [PRIVATE-t1][PRIVATE-L1], collapsed [PRIVATE-L2][], shortcut [PRIVATE-L3], kept [PRIVATE-t4][PRIVATE-L4].',
    'Case and spacing [private-l1], [PRIVATE-t5][ private-L2 ], multi-line [PRIVATE-a',
    'b][PRIVATE-L3], kept shortcut [PRIVATE-L4].',
    '',
    `[PRIVATE-L1]: /notes/${ids.note}`,
    `[PRIVATE-L2]: </topics/${ids.topic}/${ids.privPage}> "PRIVATE-title"`,
    `  [PRIVATE-L3]: /boards/${ids.privBoard} 'PRIVATE-title'`,
    `[PRIVATE-L4]: /snippets/${ids.keptSnippet}`,
  ].join('\n');
}

/** sanitizeReferenceCases rewritten: every usage inline, every definition gone (empty lines stay). */
export function sanitizeReferenceExpected(ids: SanitizeIds): string {
  return [
    'Full [Unavailable item](/notes/unavailable), collapsed [Unavailable item](/topics/unavailable/unavailable), ' +
      `shortcut [Unavailable item](/boards/unavailable), kept [link](/snippets/${ids.keptSnippet}).`,
    'Case and spacing [Unavailable item](/notes/unavailable), [Unavailable item](/topics/unavailable/unavailable), ' +
      `multi-line [Unavailable item](/boards/unavailable), kept shortcut [link](/snippets/${ids.keptSnippet}).`,
    '',
    '',
    '',
    '',
    '',
  ].join('\n');
}

/** Link text nested deeper than the patterns know: the whole field must be replaced. */
export function sanitizeFailClosed(ids: SanitizeIds): string {
  return `Intro [PRIVATE-deep [one [two]]](/notes/${ids.note}) end`;
}

/** Ids that must never appear in a share payload: the topic's own id and everything outside the bundle. */
export function hiddenIds(ids: SanitizeIds): string[] {
  return [ids.topic, ids.privPage, ids.note, ids.privSnippet, ids.privBoard, ids.otherTopic, ids.otherPage, ids.otherSnippet];
}
