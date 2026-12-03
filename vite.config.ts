import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// `vite preview` (and so the leak check) sends the same site-wide headers as Vercel, CSP included.
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
const siteHeaders = vercel.headers.find((rule) => rule.source === '/(.*)')?.headers ?? [];

export default defineConfig({
  plugins: [react()],
  preview: { headers: Object.fromEntries(siteHeaders.map(({ key, value }) => [key, value])) },
});
