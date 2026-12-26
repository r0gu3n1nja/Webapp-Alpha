import type { Backup, DataEnvelope, Snippet, Whiteboard } from '../types/models';
import type { ZipEntry } from '../utils/zip';
import { requireHtmlSource } from './htmlDocuments';
import type { MediaFile } from './media';

/** One images zip stays below this, so a phone can build it in memory. */
export const IMAGE_PART_BYTES = 250 * 1024 * 1024;

const MEDIA_REF = /media:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:webp|jpg))/g;

/** `learning-hub-<what>-YYYY-MM-DD.<ext>` */
export const exportFileName = (what: string, ext: string, now = new Date()) =>
  `learning-hub-${what}-${now.toISOString().slice(0, 10)}.${ext}`;

/**
 * The full backup as JSON: what the import reads (HTML files included), plus `exportedAt`.
 * Share tokens are left out (a leaked file must not open anything); an import issues new ones.
 */
export function toExportJson(data: DataEnvelope, now = new Date()): string {
  const strip = <T extends { shareToken?: string }>(items: T[]) =>
    items.map(({ shareToken: _token, ...item }) => item);
  return JSON.stringify(
    {
      ...data,
      exportedAt: now.toISOString(),
      topics: strip(data.topics),
      snippets: strip(data.snippets),
      whiteboards: strip(data.whiteboards),
    },
    null,
    2,
  );
}

export function slug(text: string): string {
  const s = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return s || 'untitled';
}

const pad = (n: number) => String(n + 1).padStart(2, '0');

/** `media:<name>` becomes a path to `images/<name>` relative to the file at `path`. */
export function relativeImages(markdown: string, path: string): string {
  const up = '../'.repeat(path.split('/').length - 1);
  return markdown.replace(MEDIA_REF, (_whole, name: string) => `${up}images/${name}`);
}

const withTitle = (title: string, body: string) =>
  /^#\s/.test(body.trimStart()) ? body : `# ${title || 'Untitled'}\n\n${body}`;

function snippetMarkdown(snippet: Snippet): string {
  const longest = Math.max(0, ...(snippet.code.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  const tags = snippet.tags.length ? `Tags: ${snippet.tags.join(', ')}\n\n` : '';
  const description = snippet.description ? `${snippet.description}\n\n` : '';
  return `# ${snippet.title || 'Untitled'}\n\n${tags}${description}${fence}${snippet.language}\n${snippet.code}\n${fence}\n`;
}

/** An Excalidraw file (opens in Excalidraw). */
function excalidrawFile(board: Whiteboard): string {
  const scene = (board.scene ?? {}) as { elements?: unknown; appState?: { viewBackgroundColor?: unknown } };
  return JSON.stringify(
    {
      type: 'excalidraw',
      version: 2,
      source: 'learning-hub',
      elements: Array.isArray(scene.elements) ? scene.elements : [],
      appState: typeof scene.appState?.viewBackgroundColor === 'string' ? { viewBackgroundColor: scene.appState.viewBackgroundColor } : {},
      files: {},
    },
    null,
    2,
  );
}

/** Paths stay unique: a repeated name gets -2, -3, … */
function uniquePaths() {
  const used = new Set<string>();
  return (dir: string, base: string, ext: string) => {
    let path = `${dir}/${base}${ext}`;
    for (let n = 2; used.has(path); n += 1) path = `${dir}/${base}-${n}${ext}`;
    used.add(path);
    return path;
  };
}

/**
 * Markdown export: topics/<NN>-<topic>/<NN>-<page>.md, notes/*.md, snippets/*.md and
 * boards/*.excalidraw. An HTML document is written as <NN>-<title>.html, exactly as uploaded. Image references point at images/, which the images export holds.
 */
export function toMarkdownEntries(data: DataEnvelope & Partial<Backup>): ZipEntry[] {
  const path = uniquePaths();
  const entries: ZipEntry[] = [];
  const add = (file: string, text: string) => entries.push({ path: file, data: relativeImages(text, file) });

  const topics = [...data.topics].sort((a, b) => a.order - b.order);
  topics.forEach((topic, t) => {
    const dir = path('topics', `${pad(t)}-${slug(topic.name)}`, '');
    if (topic.description) add(`${dir}/README.md`, `# ${topic.name}\n\n${topic.description}\n`);
    data.pages
      .filter((page) => page.topicId === topic.id)
      .sort((a, b) => a.order - b.order)
      .forEach((page, p) => {
        const name = `${pad(p)}-${slug(page.title)}`;
        if (page.format === 'html') {
          entries.push({ path: path(dir, name, '.html'), data: requireHtmlSource(page, data.htmlSources?.[page.id]) });
        } else {
          add(path(dir, name, '.md'), withTitle(page.title, page.contentMd));
        }
      });
  });
  for (const note of data.notes) {
    const tags = note.tags.length ? `Tags: ${note.tags.join(', ')}\n\n` : '';
    add(path('notes', slug(note.title), '.md'), `# ${note.title || 'Untitled'}\n\n${tags}${note.contentMd}`);
  }
  for (const snippet of data.snippets) add(path('snippets', slug(snippet.title), '.md'), snippetMarkdown(snippet));
  for (const board of data.whiteboards) entries.push({ path: path('boards', slug(board.title), '.excalidraw'), data: excalidrawFile(board) });
  entries.push({
    path: 'README.md',
    data: '# Learning Hub export\n\nImages are in the separate images export: extract it into this folder so `images/` sits next to `topics/`.\n',
  });
  return entries;
}

/** Splits files into groups of at most `limit` bytes (a single larger file gets its own group). */
export function imageParts(files: MediaFile[], limit = IMAGE_PART_BYTES): MediaFile[][] {
  const parts: MediaFile[][] = [];
  let current: MediaFile[] = [];
  let size = 0;
  for (const file of files) {
    if (current.length > 0 && size + file.size > limit) {
      parts.push(current);
      current = [];
      size = 0;
    }
    current.push(file);
    size += file.size;
  }
  if (current.length > 0) parts.push(current);
  return parts;
}
