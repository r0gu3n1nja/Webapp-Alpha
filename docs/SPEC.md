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
- **No AI features and no server code.** The only backend is Supabase (Postgres + Auth + Storage) reached from the browser with the public anon key. The `service_role` key is never used in the app, the repo or CI.
- All data access goes through the async `DataStore` interface (`src/data/store.ts`). UI never touches storage directly. This is what lets us swap to IndexedDB and then Supabase.
- All access checks live in `src/auth/permissions.ts`, applied in the store **and** in the UI. With Supabase, row-level security (RLS) enforces the same rules on the server; anonymous share access goes only through the `get_shared` database functions.
- No network requests except Google Fonts, user-provided image URLs and the project's own Supabase API (`https://<ref>.supabase.co`). Excalidraw assets must be self-hosted.
- No real company, client, IP, email or secret values in code, seed data or commits.
- Ask before adding a dependency.

## Zero-cost constraint
- Allowed services: **Vercel Hobby + Supabase Free + GitHub Free** only.
- **Hosting (decided): Vercel Hobby**, connected to GitHub, with a preview deploy per branch. `vercel.json` (SPA rewrite to `/index.html`) is the only host-specific file; it also holds the security headers, including a full Content Security Policy (PR 9a).
- No paid plans, no payment methods on any account, no custom domain.
- No dependency or service that needs billing (including "free tiers" that require a card).
- If a feature would need a paid tier, **stop and ask me** before building it.

## Roles and visibility (decided 2026-11-30, replaces the Friend model)
- **Owner (only account):** full edit. Signs in by Supabase email magic link. **Sign-ups are never open** (order decided 2026-12-01, replaces "sign in, then turn sign-ups off"): turn "Allow new users to sign up" off, create the Owner user in the dashboard (Authentication → Users → Add user), insert the `app_owner` row, then set `VITE_DATA_BACKEND=supabase` on Production and sign in. The app requests links with `shouldCreateUser: false`. The Owner is identified by the `app_owner` row (their auth user id), never by an editable role column; any other signed-in account sees "No access". The local demo (`VITE_DATA_BACKEND` unset) keeps its mock Owner sign-in.
- **No friend accounts.** Removed: Friend role, friends list, profiles, "Viewing as Owner / Friend" switch, `/shared` ("Shared by me / with me").
- **Anonymous viewer:** anyone holding a share link (`/s/:shareToken`). Read-only, no account.
- **Visibility:** `private` | `link`. Existing `friends` items migrate to `private` (local data and the Supabase import).
- **Sharing unit = a whole topic.** One topic link opens a read-only view of the topic; the viewer moves through its pages. Pages set to `private` stay hidden; a page set to `link` is shown only through its topic's link (pages have no link of their own). The topic view also shows snippets and boards linked to the topic (a board may also name one of its pages), each only if it is itself set to `link`. **Notes are never shown on share links.**
- **Single-item links** stay possible for snippets and boards.
- **Rotating a link** issues a new token and kills the old one. Leaving `link` kills the token; returning to `link` issues a new one.
- The share view returns **display fields only** (no owner id, visibility, tokens or ids of hidden items). Never show the title of an item the viewer can't access — show "Unavailable item".
- New pages are **private**, also in `link` topics; the Owner publishes each page explicitly.
- "Save as snippet" creates a **private** snippet.
- Progress: the Owner's own progress only. Progress for share-link viewers is deferred (see Remaining work).

## What exists (Phases 1–3, verify against the code)
- **Shell:** sidebar (collapses below 900 px), routing, mock sign-in, `/settings` with viewing-as toggle and "Reset demo data", toasts, `Ctrl/Cmd+K` quick search.
- **Themes:** Cyber Lab (dark + light), Hacker Terminal, Cyber Blueprint, via tokens in `tokens.css` / `[data-theme]`.
- **Topics:** topic overview, Markdown page reader (GFM tables, callouts `**Tip:** / **Warning:** / **Splunk analogy:**`, code blocks with Copy), split-view editor with autosave, progress tracking, Markdown import splitting at `## `.
- **Notes:** list rail with text and `#tag` filter, Write / Split / Preview editor, toolbar (heading, bold, italic, checklist, code block, image by URL, link whiteboard), interactive checklists, tags, topic/page links, visibility, "Save as snippet" with toast.
- **Snippets:** list with language + tag filters, CodeMirror 6 mounted directly (lazy-loaded, theme-synced), languages bash/yaml/json/ini/spl/python/powershell/sql/plaintext with plain-text fallback for spl, Markdown description, Copy.
- **Data:** `LocalStorageStore`, `schemaVersion` + migration, seed (owner "Indrajit", friend "Demo Friend", topics Cribl / Splunk / CrowdStrike NG SIEM / SentinelOne). Session and viewing-as stored under a separate key. Theme is a device preference stored under its own key (`learning_hub_prefs`), not part of the session.
- *(Historical — the Friend role, viewing-as switch and Demo Friend are removed in PR 5b; see Roles and visibility.)*

## Data model (intent)
```ts
type Visibility = 'private' | 'link';          // 'friends' removed; migrates to 'private'
interface User { id: string; name: string; email: string; } // the Owner only
interface Base { id: string; ownerId: string; visibility: Visibility;
  shareToken?: string; createdAt: string; updatedAt: string; }
type TopicIconKey = 'network' | 'radar' | 'shield' | 'lock' | 'terminal' | 'database';
interface Topic extends Base { name: string; description: string; color: string; icon?: TopicIconKey; order: number; }
interface Page extends Base { topicId: string; title: string; contentMd: string; order: number; }
interface Note extends Omit<Base, 'visibility' | 'shareToken'> { title: string; contentMd: string; tags: string[]; topicId?: string; pageId?: string; }
interface Snippet extends Base { title: string; language: string; code: string; description: string; tags: string[]; topicId?: string; }
interface Whiteboard extends Base { title: string; scene: unknown; topicId?: string; pageId?: string; }
interface Progress { userId: string; pageId: string; completedAt: string; } // Owner only
```
Pages carry `visibility` but never a `shareToken` (they are shared only through their topic). Notes have no `visibility` or `shareToken`: notes are never shared.

---

## Remaining work (after Step 0, one phase per branch + PR)

**Phase 4 — Storage + Whiteboards**
1. Replace `LocalStorageStore` with an IndexedDB implementation of the same interface (migrate existing localStorage data once, then remove it). Keep session prefs in localStorage.
2. Check `@excalidraw/excalidraw` works with React 19 before installing; report if not.
3. Boards list (title, linked topic, updated time) and board screen: top bar (title, linked topic/page, Export PNG, visibility, Share), lazy-loaded full-area canvas, debounced scene autosave, view-only for Friends, theme-aware.
4. Self-host Excalidraw fonts/assets (`EXCALIDRAW_ASSET_PATH`). Zero CDN requests.

**Phase 4 — done** except item 1 (IndexedDB): superseded by Supabase; `LocalStorageStore` stays as the demo/offline backend.

**New order (decided 2026-11-30).** One PR per item, each branched fresh from `main` after the previous PR merges. Details and status: `docs/ARCHITECTURE.md` → "Phase 5+ plan".

| PR | Scope |
|---|---|
| **5a** | Supabase schema + RLS + triggers + `get_shared` functions, Owner-only access, pgTAP + API tests and a CI job. **App unchanged.** Merging deploys the migrations. |
| **5b** | *(done, merged)* Link-only model in the app (`permissions.ts`, types, seed, local migration `friends` → `private`, remove viewing-as and `/shared`, update tests and the leak check); `SupabaseStore` behind `VITE_DATA_BACKEND`; magic-link sign-in; one-time Owner import of local data; M6 (save on tab close). |
| **5c** | *(done, PR open)* `/s/:token` share page: read-only topic view with page navigation, linked snippets/boards; single snippet/board views. |
| **6** | *(done, merged in #11)* Notion-like editor: inline page editing, "/" menu with page/snippet/whiteboard blocks, Markdown toggle, Import .md (library comparison first). Scope below. |

**Revised order after PR 6 (decided 2026-12-02, replaces the old 6b → 7 → 8 → 9 order).** Same rule: one PR per item, each branched fresh from `main` after the previous merges.

| PR | Scope |
|---|---|
| **6a-fix** | Create new in the editor pickers. `/snippet` picker: "New snippet" at the top opens an inline form (title, language, code) that creates a **private** snippet in the current topic and inserts it as an embed. `/whiteboard` picker: "New board" at the top asks for a title, creates a **private** board (in the current topic), inserts it as an embed, then opens the board full-screen over the page for drawing; closing returns to the page with the preview refreshed. Empty pickers show the Create button instead of "No … yet". Picker rows show the title, a small thumbnail (boards) or the language (snippets), and the relative update time. |
| **6b** | Security S1, **before any share link is sent**: `get_shared` returns raw page Markdown and snippet descriptions, so link text naming hidden items reaches anonymous viewers in the JSON (the DOM is clean). Neutralise it (in `get_shared` or on save), with pgTAP and leak-check coverage of the response body. Details: `docs/ARCHITECTURE.md` → S1. |
| **6c** | *(built, PR open)* Layout. A collapsible left sidebar (icon rail; the collapsed state is remembered per device). The page switcher moves into the heading: hovering the topic in the breadcrumb previews its pages; clicking opens a popover with all pages, their private/link state, and "+ New page". The page-list card and the "Mark as complete" card are removed; completion becomes a check icon by the page title. Content full-width, the document centred. |
| **6d** | Inline notes. Select text → "Add note" → a subtle highlight; hovering shows the note; clicking edits or deletes it. The page Markdown is **never changed**: the note stores an anchor (quote + prefix/suffix text) in a new `notes.anchor` column (migration; Owner-only RLS unchanged). Notes whose anchor no longer matches go to an "Unanchored notes" list. The right notes panel becomes a collapsible drawer listing all the page's notes; adding a note without a selection still works. Notes never appear on share pages. |
| **7** | *(merged)* Images in Supabase Storage: private `media` bucket (migration), Owner-only upload/delete, browser compression (WebP, ≤ 1600px, ≤ 2 MB, no library), `/image` upload + paste/drop, `media:` references in Markdown, 1-hour signed URLs, share pages show an image only while something currently shared references it (Storage policy; rotating a link does not revoke images while the page stays shared, accepted 2026-12-03), storage usage + unused-image cleanup in Settings. Keep-alive and weekly encrypted backup were already merged; the backup does not include image files (accepted 2026-12-03). Also the line-break fix (stored `<br>` rendered as text). |
| **8** | *(built, PR open)* Then search + Settings (full-text search, export JSON/Markdown, import JSON backup). Also (added 2026-12-03): **export images** (the weekly backup holds no image files). |
| **9** | *(split 2026-12-03 into 9a security headers, 9b share page and UX fixes, 9c responsive, accessibility and docs; see `docs/ARCHITECTURE.md` → D12)* Polish, last: responsive pass, state audit, accessibility in every theme, CSP in `vercel.json` (incl. `connect-src https://*.supabase.co`), README. Also (added 2026-12-03): reuse `PageSwitcher` on the share page (shared pages only, no badges/checks/+ New page); the one-frame flash of the saved sidebar state and theme on load (accepted in 6c); the share page shows a page's title twice (the page heading plus the content's own first heading, pre-existing). Also (added 2026-12-03, from 6d): on a phone, after adding a note the quote stays selected, so tapping it opens the OS selection menu instead of the note (clear the selection after adding); the "Add note" button and the note hover card hide on scroll instead of following the text. |

**PR 6 — Notion-like editor (scope decided 2026-12-02, built in `phase6-editor`)**
- **Inline editing in the page** (the reader becomes the editor for the Owner; the split view goes). The stored format stays **Markdown**.
- **"/" menu**: headings, lists, checklist, code block, table, callout, divider, image, plus:
  - **/page** — creates a new **private** page in the same topic and inserts a link to it. Pages stay **flat** (no sub-pages).
  - **/snippet** — an embedded snippet or a link to it.
  - **/whiteboard** — an embedded, minimized, **read-only preview** of the board **or** a link; toggleable per block.
- **Markdown toggle**: switch a page to raw Markdown editing and back.
- **Import .md** on a page: **replace** or **append** the page's content.
- **Embeds** are saved in the Markdown as a tag carrying the item id and the mode (embed or link); the exact syntax is chosen in the comparison step, must round-trip, and must stay readable as plain Markdown. **Chosen (2026-12-02):** a paragraph holding only `[snippet](/snippets/<id> "embed")` or `[whiteboard](/boards/<id> "link")` — an ordinary link whose title is the mode and whose text is a fixed word, never the item's title. **Library: Milkdown** (`@milkdown/kit`, MIT). Share pages show an embed **only if that item is itself shared** (`link`); otherwise "Unavailable item", as for internal links today. An embed of a `link` item from **another topic** also shows "Unavailable item" (it is not in that topic's bundle; decided 2026-12-02, no SQL change).
- **Library comparison first**: **Milkdown**, **TipTap + a Markdown extension** and **BlockNote** on Markdown round-trip fidelity (GFM tables, task lists, callouts, fenced code with language, internal links, the embed tag), React 19 support, bundle size (lazy chunk) and licence. **No paid add-ons** (no TipTap Pro, no TipTap Cloud / collaboration services).
- **Also in PR 6 (confirmed 2026-12-02):** the same editor for notes and snippet descriptions; inline Markdown shortcuts (e.g. `## ` → heading); block drag **only if the chosen library supports it cheaply**.

**Deferred**
- Progress for share-link viewers (mild feature), e.g. kept in the viewer's own browser storage. Not scheduled.
- Board images in Storage (Excalidraw image tool stays off until then).

## Definition of done (every phase)
- `npm run build` and tests pass; no TypeScript errors.
- Anonymous share views checked: no private items or titles visible, no edit controls. From PR 5a on, RLS tests prove a non-owner and an anonymous session can't read private rows through the API.
- Data survives reload.
- Network tab shows no unexpected requests.
- README and `docs/ARCHITECTURE.md` updated; summary of files changed and anything left incomplete.
