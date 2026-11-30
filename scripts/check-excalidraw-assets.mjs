// Fails the build if any Excalidraw font is missing from dist/, since a missing font silently falls back to the esm.sh CDN.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const list = (url) =>
  readdirSync(fileURLToPath(url), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath.slice(fileURLToPath(url).length)}/${entry.name}`.replace(/^\/+/, ''));

const expected = list(new URL('../node_modules/@excalidraw/excalidraw/dist/prod/fonts', import.meta.url));
let actual = [];
try {
  actual = list(new URL('../dist/excalidraw-assets/fonts', import.meta.url));
} catch {
  // dist/excalidraw-assets/fonts missing entirely: every font is reported below.
}
const missing = expected.filter((file) => !actual.includes(file));

if (expected.length === 0 || missing.length > 0) {
  console.error(`Excalidraw font check failed: ${missing.length} of ${expected.length} fonts missing from dist/excalidraw-assets/fonts.`);
  for (const file of missing.slice(0, 20)) console.error(`  missing: ${file}`);
  process.exit(1);
}
console.log(`Excalidraw font check: all ${expected.length} fonts present in dist/.`);
