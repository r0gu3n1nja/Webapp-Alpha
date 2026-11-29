// Copies Excalidraw's fonts (incl. CJK) into public/ so the app never falls back to the esm.sh CDN.
import { cpSync, rmSync } from 'node:fs';

const from = new URL('../node_modules/@excalidraw/excalidraw/dist/prod/fonts', import.meta.url);
const to = new URL('../public/excalidraw-assets/fonts', import.meta.url);

rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
