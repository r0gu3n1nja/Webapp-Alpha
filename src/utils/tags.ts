/**
 * Normalizes a single tag: trims whitespace, strips leading '#', and lowercases.
 */
export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').trim().toLowerCase();
}

/**
 * Normalizes and deduplicates an array of tags while preserving order.
 */
export function normalizeTags(tags: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of tags) {
    const cleaned = normalizeTag(raw);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  }

  return result;
}

/**
 * Parses comma- or whitespace-separated tag input into normalized, deduplicated tags.
 */
export function parseTagsInput(raw: string): string[] {
  if (!raw.trim()) {
    return [];
  }
  return normalizeTags(raw.split(/[\s,]+/));
}
