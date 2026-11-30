# Learning Hub — Build Spec v2 (Claude Code handover)

Learning Hub is a personal web app where I store what I learn (topics → pages), take notes, save code/config snippets and draw on whiteboards. Friends sign in and **read** what I share. Phases 1–3 were built in Google AI Studio; you (Claude Code) now own the codebase.

**The code is the source of truth.** This spec describes the intent. Where the code and this spec differ, don't silently "fix" either: list the difference and ask me which is right.

---

## Step 0 — Understand, analyze, improve (do this first, nothing else)

Work in plan mode. Do not add features until I approve the fix list.

**0.1 Understand**
- Read the whole repo: `README.md`, `package.json`, configs, `src/`.
- Run `npm install`, `npm run build`, `npm run lint` (if configured) and report results.
- Write `docs/ARCHITECTURE.md`: folder map, providers, routing, `DataStore` interface and methods, permission functions, theme system, data model as actually implemented, and a "Spec vs code differences" table.

**0.2 Analyze** — report findings grouped by priority (Critical / High / Medium / Low), each with file + line and a suggested fix:
1. **Security and permissions:** can a Friend or an anonymous `/s/:token` viewer see private items, or titles of private topics/pages/boards, anywhere? Check lists, search, Home, internal Markdown links, breadcrumbs, direct URLs and toasts. Is Markdown rendered safely (no raw HTML, no `dangerouslySetInnerHTML`, no unsafe URL schemes)? Is the share token cleared when visibility leaves `link`?
2. **Architecture rules:** direct `localStorage` use outside the store, UI calling storage directly, permission logic outside `permissions.ts`, sync methods that should be async.
3. **AI Studio leftovers:** Gemini/API keys, server code, AI Studio-only config or imports, Tailwind remnants, unused dependencies, dead or commented-out code, `console.log`.
4. **Type safety:** `any`, `@ts-ignore`, non-null assertions hiding real nulls.
5. **Bugs and fragile code:** autosave (debounce, flush on navigation and `beforeunload`), checklist toggling, tag handling, seed bootstrapping, schema migration.
6. **UX consistency:** loading/empty/error states, theme token usage (no hard-coded colours), accessibility (real buttons/labels, focus, contrast in all themes), mobile layout below 900 px.
7. **Performance:** bundle size per chunk; heavy modules (CodeMirror, Markdown, highlighter) lazy-loaded.

**0.3 Improve** — after I approve, fix in small commits, one concern per commit, `npm run build` passing after each. Don't change behaviour I didn't approve. Add tests (Vitest) for `permissions.ts`, the store, and checklist toggling before refactoring them.

---

## Project constraints (keep these — generic skills don't know them)
- Client-side React 19 + Vite + TypeScript strict. Plain CSS + CSS Modules + design tokens. No Tailwind, no UI kits.
- **No AI features, no API keys, no server code** until the Supabase step.
- All data access goes through the async `DataStore` interface (`src/data/store.ts`). UI never touches storage directly. This is what lets us swap to IndexedDB and then Supabase.
- All access checks live in `src/auth/permissions.ts`, applied in the store **and** in the UI.
- No network requests except Google Fonts (and user-provided image URLs). Excalidraw assets must be self-hosted.
- No real company, client, IP, email or secret values in code, seed data or commits.
- Ask before adding a dependency.

## Zero-cost constraint
- Allowed services: **Vercel Hobby + Supabase Free + GitHub Free** only.
- **Hosting (decided): Vercel Hobby**, connected to GitHub, with a preview deploy per branch. `vercel.json` (SPA rewrite to `/index.html`) is the only host-specific file; security headers, including a full Content Security Policy, will go there later.
- No paid plans, no payment methods on any account, no custom domain.
- No dependency or service that needs billing (including "free tiers" that require a card).
- If a feature would need a paid tier, **stop and ask me** before building it.

## Roles and visibility (current rules)
- **Owner:** full edit. Signed in automatically as Owner (mock auth) except on `/s/:shareToken`, which always renders as an anonymous viewer.
- **Friend:** read-only. Sees `friends` and `link` items only. "Viewing as Owner / Friend" toggle exists in the sidebar user card and Settings. Friends may mark their own pages complete; the Owner's "Viewing as Friend" preview never writes data, so "Mark as complete" is hidden there.
- **Visibility:** `private` | `friends` | `link`. A page's effective visibility is the stricter of its topic and itself. Notes, snippets and boards don't inherit, but never show a viewer the title of a topic/page/board they can't access — show "Unavailable item".
- "Save as snippet" creates a **private** snippet. Leaving `link` visibility clears `shareToken`.
- Owner sees "Shared by me" (all non-private items); Friend sees "Shared with me".

## What exists (Phases 1–3, verify against the code)
- **Shell:** sidebar (collapses below 900 px), routing, mock sign-in, `/settings` with viewing-as toggle and "Reset demo data", toasts, `Ctrl/Cmd+K` quick search.
- **Themes:** Cyber Lab (dark + light), Hacker Terminal, Cyber Blueprint, via tokens in `tokens.css` / `[data-theme]`.
- **Topics:** topic overview, Markdown page reader (GFM tables, callouts `**Tip:** / **Warning:** / **Splunk analogy:**`, code blocks with Copy), split-view editor with autosave, progress tracking, Markdown import splitting at `## `.
- **Notes:** list rail with text and `#tag` filter, Write / Split / Preview editor, toolbar (heading, bold, italic, checklist, code block, image by URL, link whiteboard), interactive checklists, tags, topic/page links, visibility, "Save as snippet" with toast.
- **Snippets:** list with language + tag filters, CodeMirror 6 mounted directly (lazy-loaded, theme-synced), languages bash/yaml/json/ini/spl/python/powershell/sql/plaintext with plain-text fallback for spl, Markdown description, Copy.
- **Data:** `LocalStorageStore`, `schemaVersion` + migration, seed (owner "Indrajit", friend "Demo Friend", topics Cribl / Splunk / CrowdStrike NG SIEM / SentinelOne). Session and viewing-as stored under a separate key. Theme is a device preference stored under its own key (`learning_hub_prefs`), not part of the session.

## Data model (intent)
```ts
type Visibility = 'private' | 'friends' | 'link';
type Role = 'owner' | 'friend';
interface User { id: string; name: string; email: string; role: Role; }
interface Base { id: string; ownerId: string; visibility: Visibility;
  shareToken?: string; createdAt: string; updatedAt: string; }
type TopicIconKey = 'network' | 'radar' | 'shield' | 'lock' | 'terminal' | 'database';
interface Topic extends Base { name: string; description: string; color: string; icon?: TopicIconKey; order: number; }
interface Page extends Base { topicId: string; title: string; contentMd: string; order: number; }
interface Note extends Base { title: string; contentMd: string; tags: string[]; topicId?: string; pageId?: string; }
interface Snippet extends Base { title: string; language: string; code: string; description: string; tags: string[]; topicId?: string; }
interface Whiteboard extends Base { title: string; scene: unknown; topicId?: string; pageId?: string; }
interface Progress { userId: string; pageId: string; completedAt: string; }
interface Friend { id: string; name: string; email: string; }
```

---

## Remaining work (after Step 0, one phase per branch + PR)

**Phase 4 — Storage + Whiteboards**
1. Replace `LocalStorageStore` with an IndexedDB implementation of the same interface (migrate existing localStorage data once, then remove it). Keep session prefs in localStorage.
2. Check `@excalidraw/excalidraw` works with React 19 before installing; report if not.
3. Boards list (title, linked topic, updated time) and board screen: top bar (title, linked topic/page, Export PNG, visibility, Share), lazy-loaded full-area canvas, debounced scene autosave, view-only for Friends, theme-aware.
4. Self-host Excalidraw fonts/assets (`EXCALIDRAW_ASSET_PATH`). Zero CDN requests.

**Phase 5 — Sharing, Search, Settings**
- Share dialog (Private / Friends / Anyone with link + copy link) on pages, notes, snippets, boards.
- `/s/:shareToken` public read-only renderer; `/shared` lists.
- Full-text search (titles, Markdown, tags, snippet code) respecting permissions, grouped by type, keyboard navigable.
- Settings: friends list, export all data as JSON, export notes/pages as Markdown, import JSON backup (validate before writing).

**Phase 6 — Polish**
- Responsive pass, state audit, accessibility audit in every theme, README update.

**Phase 7 — Supabase + deploy**
- Supabase Postgres + Auth (email magic link) + Storage (local image uploads).
- `SupabaseStore` implementing `DataStore`; row-level security policies that mirror `permissions.ts` exactly (including topic → page inheritance and share tokens).
- Tests: a Friend session and an anonymous session cannot read private rows through the API directly.
- Keep-alive job for the free tier, weekly backup export, deploy on Vercel Hobby (production from `main`, preview deploys per branch); add security headers including a full CSP (`font-src 'self' https://fonts.gstatic.com` at minimum) in `vercel.json`.

## Definition of done (every phase)
- `npm run build` and tests pass; no TypeScript errors.
- Friend and anonymous views checked: no private items or titles visible, no edit controls.
- Data survives reload.
- Network tab shows no unexpected requests.
- README and `docs/ARCHITECTURE.md` updated; summary of files changed and anything left incomplete.
