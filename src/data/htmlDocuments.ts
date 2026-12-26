import type { Page } from '../types/models';

// HTML documents: `pages.content_md` holds only search text, the file itself is kept apart
// (Supabase: page_html; local demo: HTML_STORAGE_KEY). The file is untrusted and never changed.

/** Same limit as the check on public.page_html.source, in UTF-8 bytes. */
export const HTML_MAX_BYTES = 5 * 1024 * 1024;
/** Search reads this much of a text (private.search_doc), so an HTML document stores no more. */
export const SEARCH_TEXT_MAX_CHARS = 200_000;

/** The first SEARCH_TEXT_MAX_CHARS characters, counted like Postgres `left()`: an emoji is one, never half. */
export function capSearchText(text: string): string {
  if (text.length <= SEARCH_TEXT_MAX_CHARS) {
    return text;
  }
  let end = 0;
  for (let count = 0; count < SEARCH_TEXT_MAX_CHARS && end < text.length; count += 1) {
    end += text.codePointAt(end)! > 0xffff ? 2 : 1;
  }
  return text.slice(0, end);
}

/** What a Postgres text can't hold: a null character, or half of a surrogate pair. */
const UNSTORABLE = /[\0\p{Surrogate}]/u;

export function isStorableText(text: string): boolean {
  return !UNSTORABLE.test(text);
}

/** Why the database would refuse this file, or null when it is fine. */
export function htmlSourceProblem(source: unknown): string | null {
  if (typeof source !== 'string') return 'its HTML file is missing';
  if (source.includes('\0')) return 'its HTML file contains a null character';
  if (!isStorableText(source)) return 'its HTML file contains a broken character';
  if (new TextEncoder().encode(source).length > HTML_MAX_BYTES) return 'its HTML file is larger than 5 MB';
  return null;
}

export function assertHtmlSource(source: string): void {
  const problem = htmlSourceProblem(source);
  if (problem) {
    throw new Error(`This document can't be saved: ${problem}.`);
  }
}

/** The file of an HTML page for an export. Throws rather than leaving it out: a backup must be complete. */
export function requireHtmlSource(page: Page, source: string | null | undefined): string {
  if (typeof source !== 'string') {
    throw new Error(`Nothing was exported: the HTML file of "${page.title}" could not be read.`);
  }
  return source;
}
