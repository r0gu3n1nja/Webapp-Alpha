import type { DataEnvelope } from '../types/models';

/** A stored image: `<uuid>.webp` or `<uuid>.jpg` at the bucket root. Same pattern as the storage insert policy. */
export const MEDIA_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$/;
const MEDIA_REF = /media:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:webp|jpg))/g;

export const MEDIA_MAX_BYTES = 2 * 1024 * 1024;
/** Free tier: 1 GB of Storage. Uploads stop a little before it. */
export const MEDIA_QUOTA_BYTES = 1024 ** 3;
export const MEDIA_UPLOAD_LIMIT_BYTES = 950 * 1024 ** 2;
/** Signed URLs live one hour (decided 2026-12-03). */
export const MEDIA_URL_SECONDS = 3600;
/** Files younger than this are never "unused": their page may not have autosaved yet. */
export const MEDIA_UNUSED_GRACE_MS = 24 * 60 * 60 * 1000;

export interface MediaFile {
  name: string;
  size: number;
  createdAt: string;
}

export class MediaError extends Error {}

/** The Markdown reference for a stored image. */
export const mediaSrc = (name: string) => `media:${name}`;

/** The file name in a `media:` src, or null for any other src. */
export function readMediaSrc(src: string | null | undefined): string | null {
  const name = src?.startsWith('media:') ? src.slice('media:'.length) : null;
  return name && MEDIA_NAME.test(name) ? name : null;
}

/** Every distinct file named by a `media:` reference in the texts. */
export function extractMediaNames(...texts: string[]): string[] {
  const names = new Set<string>();
  for (const text of texts) {
    for (const match of text.matchAll(MEDIA_REF)) names.add(match[1]);
  }
  return [...names];
}

/** Local twin of `private.media_is_shared`: referenced by a link page in a link topic, or a link snippet's description. */
export function isMediaShared(name: string, data: Pick<DataEnvelope, 'topics' | 'pages' | 'snippets'>): boolean {
  if (!MEDIA_NAME.test(name)) return false;
  const ref = mediaSrc(name);
  const linkTopics = new Set(data.topics.filter((t) => t.visibility === 'link').map((t) => t.id));
  return (
    data.pages.some((p) => p.visibility === 'link' && linkTopics.has(p.topicId) && p.contentMd.includes(ref)) ||
    data.snippets.some((s) => s.visibility === 'link' && s.description.includes(ref))
  );
}

/** Files no page, note or snippet description refers to, older than the grace period. */
export function findUnusedMedia(
  files: MediaFile[],
  data: Pick<DataEnvelope, 'pages' | 'notes' | 'snippets'>,
  now = Date.now(),
): MediaFile[] {
  const used = new Set(
    extractMediaNames(...data.pages.map((p) => p.contentMd), ...data.notes.map((n) => n.contentMd), ...data.snippets.map((s) => s.description)),
  );
  return files.filter((file) => !used.has(file.name) && now - Date.parse(file.createdAt) > MEDIA_UNUSED_GRACE_MS);
}

/**
 * Turns a "URLs for these names" call into a per-name lookup that sends one request per tick,
 * so a page with many images asks once. Names the call leaves out (or a failed call) give undefined.
 */
export function batchMediaUrls(fetchUrls: (names: string[]) => Promise<Record<string, string>>): (name: string) => Promise<string | undefined> {
  let pending: Map<string, Array<(url: string | undefined) => void>> | null = null;
  return (name) =>
    new Promise((resolve) => {
      if (!pending) {
        const batch = new Map<string, Array<(url: string | undefined) => void>>();
        pending = batch;
        queueMicrotask(() => {
          pending = null;
          fetchUrls([...batch.keys()])
            .catch(() => ({}) as Record<string, string>)
            .then((urls) => batch.forEach((resolvers, key) => resolvers.forEach((done) => done(urls[key]))));
        });
      }
      const waiting = pending.get(name) ?? [];
      waiting.push(resolve);
      pending.set(name, waiting);
    });
}
