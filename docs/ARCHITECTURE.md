# Learning Hub — Architecture (as implemented)

Snapshot of the code after v2 step 3 (upload and library; see [V2.md](V2.md)). The sections from "Build status" to "Theme system" describe the code as it is now; the Step 0 audit and Phase 4 sections further down are kept as history (they describe the Friend model removed in 5b). Step 0 findings were recorded at `bdc6039`; their status is in [Step 0.3 status](#step-03-status). The code is the source of truth; differences from `docs/SPEC.md` are listed in [Spec vs code differences](#spec-vs-code-differences).

## Build status

| Command | Result |
|---|---|
| `npm install` | Passes. |
| `npm run lint` (`tsc --noEmit`) | Passes, 0 errors. |
| `npm test` (Vitest) | 427 tests pass, 21 skipped: `permissions`, `store`, `sharedView`, `drafts`, `ownerImport`, `internalLinks`, `itemBlock`, `roundTrip`, `noteAnchors` and `notesPlugin` (editor, jsdom), `createItem`, `mermaidText`, `sceneAutosave`, `textRemeasure`, `media`, `imageCompress`, `MarkdownRenderer` (jsdom), `search`, `SearchExcerpt`, `zip`, `exportData`, and in jsdom `theme`, `TopBar`, `AppShell`, `Modal`, `Cover`, `LibraryPage`, `UploadPage`, `HtmlDocumentPage`, `TopicOverviewPage`, `NoteEditorPane`, `pageTitles`, `BoardOverlay`, plus `documentFile`, `documentExcerpt` and `covers`. `supabaseStore.test.ts` (21 contract tests) is skipped unless `SUPABASE_URL` points at a local stack; CI's `supabase` job runs it. |
| `npm run build` | Passes. Main chunk 340 kB (local mode); `/search` a 3 kB lazy chunk; share views a 7 kB lazy chunk; Markdown + Prism split into a 259 kB chunk loaded by the screens that need it; `CodeMirrorEditor` 419.5 kB lazy; `MarkdownEditor` (Milkdown) 379 kB / 118 kB gzip lazy, loaded by the Owner's page, note and snippet editors; Excalidraw lazy on `/boards/:id` and on pages with a board embed only. `postbuild` fails the build if any Excalidraw font is missing from `dist/excalidraw-assets/`. Local build: no supabase-js code in `dist`. Supabase build: supabase-js is a separate 216 kB (55 kB gzip) chunk loaded by `import()`. |
| `npm run leak-check` | Passes: share payloads (JSON) and share, signed-out and Owner views (see [PR 5c status](#pr-5c-status-built), [PR 6b status](#pr-6b-status-built)), and that an uploaded HTML file never runs, loads or reaches a share link (see [HTML documents](#html-documents)). |

## Folder map

```text
public/
  theme.js              sets the theme before first paint; carries over the old theme names
scripts/
  copy-excalidraw-assets.mjs  predev/prebuild: Excalidraw fonts → public/excalidraw-assets/ (git-ignored)
src/
  leak-check.mjs              after build: Playwright leak/network check in local mode (CI `check` job)
  main.tsx              createRoot + StrictMode, imports tokens.css + global.css
  App.tsx               ToastProvider > ThemeProvider > BrowserRouter > AppRoutes
  routes.tsx            all routes; main screens are React.lazy
  types/models.ts       domain types, Viewer, DataEnvelope, ThemeMode, topic palette/icons
  data/
    store.ts            DataStore interface, LocalStorageStore, backend selection (VITE_DATA_BACKEND)
    supabaseStore.ts    SupabaseStore: row mapping, queries, import (supabase-js via import())
    envelope.ts         localStorage read/write, schema v1→v2 migration, session, prefs, draft backups, local demo images
    media.ts            media: references, limits, isMediaShared (twin of the storage policy), unused files, batched URL lookups
    drafts.ts           saveWithDraft / takeDraft (M6)
    ownerImport.ts      backup file parsing + validation for the one-time Owner import
    htmlDocuments.ts    HTML documents: size and search text limits, checks on stored files
    search.ts           runOwnerSearch (local twin of search_workspace), search rows → results
    exportData.ts       JSON / Markdown / images export builders
    topicMutations.ts   pure topic/page/import/progress transforms
    noteSnippetMutations.ts  pure note/snippet transforms
    whiteboardMutations.ts   pure whiteboard update/delete transforms
    seed.ts             demo data + CURRENT_SCHEMA_VERSION
  auth/
    permissions.ts      all view/edit/share-token checks
    AuthContext.tsx     current Owner via DataStore, signIn / signOut, noAccess; effectiveViewer = signed-in Owner
  context/              ThemeContext, ToastContext
  components/           shared UI (AppShell, TopBar, ThemeToggle, MarkdownRenderer, ItemEmbed, BoardPreview, CodeBlock, Modal, …)
  features/             auth, library, upload, topics (HtmlDocumentPage = the plain HTML screen), notes, snippets, whiteboards (WhiteboardCanvas = locked-down Excalidraw), sharing, search, settings
  hooks/                useAsyncResource + per-screen data hooks
  features/editor/      MarkdownField (editor + Markdown toggle), MarkdownEditor (lazy Milkdown, slash menu, portal node views), milkdownSetup, markdownStyle, EditorModals
  utils/                dates, tags, markdown import, item blocks, snippet languages, covers, documentFile (reads and checks an uploaded file), documentExcerpt (card text), Mermaid text detection, zip (stored zip writer), saveFile, imageCompress (browser re-encode), markdownBreaks (<br> → line break)
  styles/               tokens.css (light and dark), global.css
```

## Providers and routing

- `ThemeProvider` follows the document's `data-theme` attribute and saves a choice through `dataStore.saveTheme` (see [Theme system](#theme-system)).
- `ToastProvider` exposes `showToast(message, tone, action?)`.
- `AuthProvider` wraps every route **except** `/s/:token/*`, so share views never sign in or read the Owner's data. `AuthGate` (in `routes.tsx`) shows `AuthErrorScreen` when the session can't load (with "Back up and reset" when local data is unreadable) or when a signed-in account is not the Owner ("No access" + Sign out), and sends signed-out visitors to `/signin`.
- `AppShell` wraps its `<Outlet />` in `Suspense` for the lazy screens.

| Route | Screen |
|---|---|
| `/s/:token/*` | `PublicSharePage` (lazy) — one `getShared` per token, then nested routes: index (topic overview, or the single snippet/board), `pages/:id`, `snippets/:id`, `boards/:id` (`getSharedBoard`); anything else "Not available" |
| `/signin` | `SignInPage` — local: "Continue as demo Owner"; Supabase: email form for a magic link |
| `/` | `LibraryPage` — `?topic=` filters |
| `/upload` | `UploadPage` — choose, check, saved; `?topic=` preselects a topic |
| `/topics/:topicId` | `TopicOverviewPage` |
| `/topics/:topicId/:pageId` | `PageReaderPage`: the Owner edits in place (`PageInlineEditor`); `?edit=1` focuses the title. An HTML document shows `HtmlDocumentPage` instead: cover, Download, Replace, Delete |
| `/notes`, `/notes/:id` | `NotesPage` |
| `/snippets`, `/snippets/:id` | `SnippetsPage` (CodeMirror lazy-loaded) |
| `/boards` | `WhiteboardsListPage` |
| `/boards/:id` | `WhiteboardPage` (top bar + lazy `WhiteboardCanvas`) |
| `/search` | `SearchPage` (lazy) — `?q=&type=` |
| `/settings` | `SettingsPage` |
| `*` | "Not available" placeholder |

### Navigation

`AppShell` = skip link, `TopBar`, `<main>` (at most 1280 px) and the quick search (`Ctrl/Cmd+K`). `useDialog` (used by `Modal`) moves focus into a dialog, keeps `Tab` inside, handles `Esc` for the top dialog only and returns focus on close. The full-screen board overlay (`BoardOverlay`) makes the page behind it `inert` instead, so Excalidraw keeps its own `Tab` and `Esc`. The quick-search shortcut does nothing while a dialog is open.

- `TopBar`: "Learning Hub" (the library), a search field that is a button opening the quick search, an Upload link (icon only below 380 px), `ThemeToggle`, and a round button with the Owner's initial. That button opens a menu (Notes, Snippets, Boards, Settings, Sign out) with the same disclosure pattern as `PageSwitcher`: `Esc` closes it and returns focus to the button.
- From 900 px up the bar is one row and stays pinned. Below that it is two rows and scrolls away.
- `--topbar-height`, `--sticky-top` and `--fill-height` in `tokens.css` carry its size, so full-height screens (boards, notes, snippets) and sticky panels follow it.
- The library lists every document, newest first, filters by topic and creates topics. With a topic chosen it links to that topic's page. New pages are made on the topic page and in `PageSwitcher`; notes, snippets and boards on their own screens.
- Share views, sign-in and the auth error screen have no top bar.

## Data layer

All methods are async and take the `viewer` first; reads filter through `permissions.ts`; creates need a signed-in viewer and updates/deletes check `canEdit(viewer, item)`. Every write calls `notify()`, and `useAsyncResource` re-fetches on every notification. Create-object builders (`newTopic`, `newPage`, `newNote`, `newSnippet`, `newWhiteboard`) and the pure `apply*` update functions are shared by both stores; `SupabaseStore` runs the update function on the row it just fetched and writes the result.

| Group | Methods |
|---|---|
| Auth/prefs | `backend`, `getCurrentUser`, `signIn(email?)`, `signOut`, `saveTheme`, `getNotesDrawerOpen`, `saveNotesDrawerOpen`, `getLastDocumentId`, `saveLastDocumentId` |
| Topics | `getTopics`, `getTopic`, `createTopic`, `updateTopic`, `deleteTopic` |
| Pages | `getLibrary` (every document without its contents), `getPagesByTopic`, `getPage`, `createPage`, `createHtmlPage`, `replaceHtmlFile`, `getHtmlSource`, `updatePage`, `deletePage`, `reorderPages`, `importMarkdownToTopic` |
| Notes | `getNotes`, `getNotesByPage`, `getNote`, `createNote`, `updateNote`, `deleteNote` |
| Snippets | `getSnippets`, `getSnippet`, `createSnippet`, `updateSnippet`, `deleteSnippet` |
| Whiteboards | `getWhiteboards`, `getWhiteboard`, `createWhiteboard`, `updateWhiteboard`, `deleteWhiteboard` |
| Progress | `getProgress`, `togglePageProgress` |
| Media (PR 7) | `uploadMedia(viewer, compressed)` → file name; `getMediaUrls(viewer, names)` (Owner; signed 1 h or data URLs); `getSharedMediaUrls(names)` (anyone; only images something currently shared references); `listMedia`; `deleteMedia` |
| Share (anonymous) | `getShared(token)` → `SharedView \| null`; `getSharedBoard(token, boardId)` → `SharedBoard \| null` |
| Search, settings (PR 8) | `search` (Owner only; `search_workspace` RPC or the local twin), `getDatabaseSize`, `exportData`, `downloadMedia`, `importMedia`, `importBackup` (both modes) |
| Other | `resetDemoData` and `recoverUnreadableData` (local only), `subscribe` |

**Backend selection** (`store.ts`): `VITE_DATA_BACKEND` unset or `local` → `LocalStorageStore`; anything else → `SupabaseStore(flag)`, which fails every call with a clear error unless the flag is `supabase` and `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` are set (no silent fallback to local storage). The flag is a build-time constant, so the unused store is tree-shaken.

**Local storage keys**: `learning_hub_data` (envelope, `schemaVersion: 2`), `learning_hub_session` (`{ userId }`; `null` = signed out, key absent = first visit, which signs the demo Owner in), `learning_hub_prefs` (`{ theme, notesDrawerOpen, lastDocumentId }`; each write merges, so saving one keeps the others), `learning_hub_data_backup` (raw copy kept by `recoverUnreadableData`), `learning_hub_drafts` (M6 draft backups, both backends), `learning_hub_media` (local demo images: `{ name: { dataUrl, size, createdAt } }`, capped at 3,000,000 data-URL characters), `learning_hub_html` (HTML files by page id, 1,500,000 characters in all). Seed is written only when the data key is absent. `migrateEnvelope` accepts versions 1–2 and always normalises to v2: `friends` → `private`, a token is kept only on a `link` topic/snippet/board, page tokens and note visibility/tokens are dropped, a malformed note `anchor` is dropped (the note is kept), friend users and their progress are dropped. Unparseable or unknown-version data throws `StoredDataError`. supabase-js keeps its own session under `sb-<ref>-auth-token`.

`localStorage` is referenced only in `src/data/envelope.ts`, in `public/theme.js` (reads the theme before the app loads) and inside supabase-js. UI files reach storage only through `dataStore` and the `drafts.ts` helpers.

**SupabaseStore specifics**: writes never send `owner_id` (database default `auth.uid()`) or `share_token` (trigger-managed: issued on entering `link`, cleared on leaving); the returned row is the result. List queries skip board scenes. `getLibrary` selects no `content_md`; `search` is one `search_workspace` RPC. Malformed ids read as "not found". Deletes always filter by id. `reorderPages` and Markdown import are several requests, not one transaction (`shortcut:` comments). `getCurrentUser` = `auth.getSession()` + `rpc('is_owner')`; `false` throws `NotOwnerError`. Magic links use PKCE, `shouldCreateUser: false` and `emailRedirectTo: location.origin`.

**M6 (save on tab close)**: Note, snippet, page and board editors flush on `pagehide` and `visibilitychange → hidden` (`utils/pageHide.ts`) as well as on unmount. Every save goes through `saveWithDraft`: a synchronous draft `{ value, baseUpdatedAt }` is written before the request and cleared on success. On the next visit `takeDraft` restores it (and autosave saves it) only if the stored record's `updatedAt` still equals `baseUpdatedAt`; otherwise the record was saved since and the draft is dropped. Over-quota drafts (very large boards) are skipped.

## Permissions (`src/auth/permissions.ts`)

| Function | Rule |
|---|---|
| `stricterVisibility(a, b)` | private < link |
| `getEffectivePageVisibility(page, topic)` | stricter of topic and page; missing topic or an HTML document → `private` (used by the share view) |
| `isOwner(viewer)` | signed in (the Owner is the only account; a non-owner never becomes a viewer) |
| `canEdit(viewer, item)` | signed in **and** `item.ownerId === viewer.id` |
| `canView(viewer, item)` | same as `canEdit`: there is no read-only account; anonymous → false |
| `canViewPage(viewer, page, topic)` | `canEdit` on both page and topic |
| `canViewByShareToken(item, token)` | visibility `link` and token matches |
| `canTrackProgress(viewer, page, topic)` | `canViewPage`, and not an HTML document |
| `NotOwnerError` | thrown by `getCurrentUser` for a signed-in account that is not in `app_owner` |

Share tokens are Owner-only: the store's `forViewer` drops `shareToken` unless `canEdit(viewer, item)`. Pages have no token: the page Share button copies the topic's link (pages are shared only through it). Notes have no visibility or Share control.

Inaccessible links: `resolveInternalHref` (`src/utils/internalLinks.ts`) turns an internal href into the item's title or "Unavailable item"; `useInternalLinkResolver` (renderer) uses it. Search is Owner-only (PR 8), so it matches link text as written.

UI gating: `PageReaderPage` and `TopicOverviewPage` use `canEdit`; Notes, Snippets, the library, Settings use `isOwner(effectiveViewer)`. Their non-owner branches (read-only views, "shared notes" empty states) can no longer be reached and are left for PR 5c/9 to remove or reuse.

## Theme system

Two themes, `light` and `dark`. Values and rules are in [V2.md](V2.md#design); `tokens.css` defines them on `:root, [data-theme="light"]` and overrides colours on `[data-theme="dark"]`, each with its `color-scheme`.

- `public/theme.js` is a blocking script in the head of `index.html`, so the right theme is there on first paint. It is a file because the CSP blocks inline scripts.
- It uses the choice saved in `learning_hub_prefs`. The old names carry over: `blueprint` is light, `cyber-lab` and `terminal` are dark. With nothing saved it follows the device setting, also while the app is open.
- The `data-theme` attribute is the source of truth. `ThemeContext` observes it, and `ThemeToggle` sets it.
- Boards and board previews pass the theme to Excalidraw. Saved scenes don't change.
- Code surfaces are dark in both themes, so the CodeMirror and Prism colours work in both.

## Data model (as implemented)

Matches the SPEC data model (link-only: `Visibility = 'private' | 'link'`; `Page` without `shareToken`; `Note` without `visibility`/`shareToken`; `User { id, name, email }` with no role), plus:

- `Topic.icon?: TopicIconKey` (`network | radar | shield | lock | terminal | database`).
- `Note.anchor?: NoteAnchor` (`{ quote, prefix, suffix }`, PR 6d): where an inline note sits in its page's text; only meaningful with `pageId`.
- `Viewer = User | null` (`null` = anonymous or signed out).
- `DataEnvelope { schemaVersion, users, topics, pages, notes, snippets, whiteboards, progress }`.
- `SessionState { userId: string | null }` (local mode only).
- `SharedView` (the `get_shared` JSON: `topic` bundle, single `snippet` or `whiteboard`) and `SharedBoard { title, scene, updatedAt }`; display fields only, `SearchResult` (`visibility` optional: notes have none).
- `Page.format` (`markdown | html`) and `Page.cover?`; `DocumentSummary` (a page without its contents, for the library).

### HTML documents

Rules are in [V2.md](V2.md#documents). The file is untrusted.

- **Storage:** `page_html` (one row per page, at most 5 MB, same owner-only policy and grants as `pages`; local mode: `learning_hub_html`). `pages.content_md` holds the search text only.
- **Writing:** `save_html_page` creates or replaces the page row and the file in one transaction, with the caller's rights. Local mode writes both keys and puts the first back if the second fails.
- **Reading a file:** `utils/documentFile.ts` checks type, size and UTF-8, then takes title, visible text and warnings with `DOMParser`, which runs and loads nothing. Everything it returns is shown as text. Download uses `application/octet-stream`, so no browser opens it as a page of the app.
- **Sharing:** `get_shared`, `private.media_is_shared` and `sharedView.ts` count Markdown pages only. References to an HTML document are cleaned like those to a private page. In both cases an address typed as plain text or as a full URL stays as the Owner wrote it, id included; it opens nothing.
- **Search:** `private.search_doc` indexes the first 200,000 characters of a text, because a `tsvector` holds at most 1 MB.
- **Export and import:** the JSON backup carries `htmlSources`; the Markdown zip holds the original `.html` files. Older backups import as Markdown pages, and an HTML document always comes in as private. Importing Markdown with "Replace" keeps the topic's HTML documents.
- **Leak check:** really uploads a hostile file and walks every screen with and without the CSP. No script may run, no frame may exist, nothing external may be requested.

## Decisions (confirmed by the Owner)

> **Superseded 2026-11-30:** rows below that mention Friends (M3, M4, Spec Q3, Q4) describe the old Friend model. Friend accounts are removed; see [Phase 5+ plan](#phase-5-plan-decided-2026-11-30).

| Topic | Decision | Done in |
|---|---|---|
| M2 page links when a topic leaves `link` | Clear the share tokens of all its pages; issue fresh ones when the topic returns to `link`, so old page links never come back | `c5cdc5b` |
| M4 / spec Q5 sharing | Friends can't copy share links or see Share buttons. All share controls are Owner-only, and the store strips `shareToken` from records returned to anyone but the item's owner (including share-link lookups and their parent topic) | `2a126ac` |
| Spec Q2 inaccessible links | Anything linked to a topic/page/board the viewer can't access shows "Unavailable item" with no title — Markdown links, note/snippet headers, list rails, Home, search subtitles (one constant: `UNAVAILABLE_ITEM_LABEL`). Breadcrumbs only render for pages the viewer can open | `ea1a4db` |
| L2 search on link text | Search matches the viewer-resolved link text (the renderer and search share `resolveInternalHref`), so a private title can't be confirmed through search. Superseded in PR 8: search is Owner-only, so the resolver step was removed | `56e78b5` |
| Spec Q1 Cyber Lab light theme | Deferred to Phase 6 | — |
| Spec Q3 Friend progress | Friends may mark their own pages complete | no change |
| Spec Q6 seed names | Vendor/product names in the seed are fine; the rule forbids client/company names and real IPs, emails and secrets | no change |
| Zero-cost | Vercel Hobby + Supabase Free + GitHub Free only; a free tier that needs a card on file counts as billing. Recorded in `docs/SPEC.md` | `053afa7` |

## Deferred items (decided, scheduled for later phases)

| # | Decision | When |
|---|---|---|
| Q4 | "Viewing as Friend" preview never writes data: "Mark as complete" is hidden while previewing (real Friend logins keep it) | Done — `2cac165` |
| Q7 | Theme stays in its own key `learning_hub_prefs` as a device preference; recorded in SPEC | Done (SPEC) |
| Q8 | `Topic.icon?: TopicIconKey` added to the SPEC data model | Done (SPEC) |
| Q9 | Whiteboards, including dropping the hard-coded `#FFFFFF` scene background | Done — `1217508`, `712728d` |
| Q10 | `/s/:token` public renderer | Done in PR 5c |
| M6 | Make `beforeunload` saves safe for an async store (synchronous draft backup or save on `pagehide`) | Done in PR 5b (both) |
| L3 | Replace mock sign-in and the viewer-less `getUsers()` with real auth (Owner magic link only) | Done in PR 5b (`getUsers` removed; local mode keeps the demo sign-in) |
| L9 | Split `NoteEditorPane` (712 lines), `store.ts` (639), `SnippetEditorPane` (561), `TopicOverviewPage` (466) | When a phase next changes each file |

## Audit findings

Verified with a headless browser run against the production build: as a Friend login, as Owner "viewing as Friend", and as anonymous `/s/:token` (all 4 seeded tokens plus an invalid one). It visited all 22 routes, including direct URLs to every seeded item, and ran quick search for 6 terms. **No private titles were rendered** (checked visible text, `title`/`aria-label` attributes and `<option>` labels). A positive control as Owner did find them. The only external requests were to Google Fonts.

Markdown rendering is safe: `react-markdown` + `remark-gfm` with no `rehype-raw`, no `dangerouslySetInnerHTML` anywhere, and react-markdown's default `urlTransform` (strips `javascript:`, `data:` and other unsafe schemes) is active for links and images.

Share tokens are cleared whenever a topic, page, note or snippet leaves `link` (`topicMutations.ts:41-45`, `:112-116`; `noteSnippetMutations.ts:34-38`, `:106-110`).

### Critical

None found.

### High

| # | Finding | File:line | Suggested fix |
|---|---|---|---|
| H1 | Saves fired when switching items, unmounting or on `beforeunload` are `void`-ed with no `catch`. If the write fails (e.g. localStorage quota), the edit is lost silently. | `NoteEditorPane.tsx:143`, `:200`; `SnippetEditorPane.tsx:129`, `:200`; `PageSplitEditor.tsx:104` | Route these through the same error path as `persistDraft` (toast + keep the draft as unsaved). Add a test for the flush path. |

### Medium

| # | Finding | File:line | Suggested fix |
|---|---|---|---|
| M1 | Store write checks use `assertOwner` (role only) and never `canEdit` (role + `ownerId`). SPEC requires checks in the store; with one owner this can't be exploited, but `SupabaseStore` must not copy it. | `store.ts:168-173`, every mutation e.g. `:410` | Load the item and check `canEdit(viewer, item)` in each mutation. |
| M2 | Page share tokens survive when the **topic** leaves `link`. The page stays non-public while its topic is private/friends, but switching the topic back to `link` silently re-activates every old page URL. | `topicMutations.ts:41-45` with `permissions.ts:90-99` | When a topic leaves `link`, clear `shareToken` on its pages too (or re-issue tokens when the topic returns to `link`). Needs your call on intended behaviour. |
| M3 | Friends can read every friend's email: `getFriends` returns the full list to any signed-in viewer, and Settings renders `friend.email`. | `store.ts:197-199`; `SettingsPage.tsx:184` | Return friends only to the Owner (Friend sees nothing or names only). |
| M4 | Records returned to Friends include `shareToken`. Harmless while all data is in the browser, but the same shape through Supabase would hand tokens to every Friend. | `store.ts` read methods (`:217-226`, `:370-385`, `:424-431`, `:475-482`) | Strip `shareToken` from records returned to non-owners. |
| M5 | Corrupt or unknown-version data bricks the app: `JSON.parse` and `migrateEnvelope` throw on every store call, including `getUsers`, so Auth fails and "Reset demo data" can't run. | `envelope.ts:26`, `:54` | Catch at `readEnvelope`, back up the raw value under another key, and show a recovery screen with "Reset". |
| M6 | `beforeunload` flushes only work because `LocalStorageStore` writes synchronously inside an `async` method. The IndexedDB store (Phase 4) will drop the last edit on tab close. | Same lines as H1 | Before Phase 4: keep a synchronous localStorage draft-backup for `beforeunload`, or save on `visibilitychange` / `pagehide`. |
| M7 | Main chunk is 677 kB: no route-level `React.lazy`, and `MarkdownRenderer` + Prism load eagerly. | `routes.tsx:1-14`; `PageReaderPage.tsx:11` | Lazy-load route screens (at least topics/notes/snippets) so Markdown + Prism split out. |
| M8 | `useAsyncResource.load` has no "still current" guard, so a store-notify refetch for the old viewer/id can land after the new one (stale data after switching "viewing as" or items). Each notify also sets `loading: true` on every mounted resource. | `useAsyncResource.ts:24-38` | Track a request counter / `active` flag in `load` as the effect already does; skip `setLoading(true)` for background refreshes. |
| M9 | No tests. SPEC 0.3 requires Vitest for `permissions.ts`, the store and checklist toggling before refactoring. | — | Add Vitest (needs approval, new dependency). |

### Low

| # | Finding | File:line | Suggested fix |
|---|---|---|---|
| L1 | Internal-link resolver returns "Unavailable item" while its index is still loading, so the Owner briefly sees accessible links as unavailable. | `useInternalLinkResolver.ts:75-113` | Return `null` (render link text) or a neutral placeholder while `data` is undefined. |
| L2 | Search matches raw Markdown, so a Friend can confirm a private item's title exists by searching text that appears in a shared note's link (`[Private title](/boards/x)`). Titles aren't displayed, only the visible note. | `queries.ts:95`, `:115` | Strip link text of inaccessible internal links before matching, or accept the risk. |
| L3 | `getUsers()` takes no viewer and returns all users with emails (used by the mock sign-in). | `store.ts:193` | Fine for mock auth; replace with real auth in Phase 7. |
| L4 | AI Studio leftovers in `vite.config.ts`: `copy-unbundled-src-assets` plugin copies `src/assets`, which doesn't exist; `DISABLE_HMR` env switch; `@` alias to repo root; `__dirname` warning. | `vite.config.ts:11-33` | Remove the plugin and `DISABLE_HMR` handling; use `import.meta.dirname`. |
| L5 | More leftovers: `.env.example` still holds AI Studio's `APP_URL` (unused anywhere); `package.json` name is `react-example`; `dev` binds `--host=0.0.0.0`, exposing the dev server to the local network. | `.env.example`; `package.json:2`, `:7` | Delete `.env.example`, rename the package, drop `--host`. |
| L6 | `// eslint-disable-next-line` comments with no ESLint configured. | `useAsyncResource.ts:35`, `:72` | Remove, or add ESLint (dependency — ask). |
| L7 | Hard-coded colours outside `tokens.css`: copy-button `rgba(...)` and the new-whiteboard scene background `#FFFFFF`. | `CodeBlock.module.css:43`, `:48`; `store.ts:495` | Add tokens; decide the board background in Phase 4 with theme-aware boards. |
| L8 | Theme save is fire-and-forget with no error handling. | `ThemeContext.tsx:44` | Catch and toast. |
| L9 | Files over the ~250-line guideline: `NoteEditorPane.tsx` (693), `store.ts` (581), `SnippetEditorPane.tsx` (546), `TopicOverviewPage.tsx` (466). | — | Split when they're next touched, after tests exist. |
| L10 | README describes the AI Studio phases but not the new `docs/` files, and its stack notes predate this cleanup. | `README.md` | Update at the end of Step 0. |

### Checked, no issue found

- Friend / anonymous views: lists, Home, Sidebar, search, breadcrumbs, toasts, direct URLs, internal Markdown links (see browser verification above).
- Direct URLs to inaccessible items show a generic "Not available" with no title (`PhasePlaceholder.tsx:47-60`, `NotesPage.tsx:218`, `SnippetsPage.tsx:281`).
- Page inheritance applied in lists, reader, search, progress summaries and share tokens.
- No `any`, `@ts-ignore`, `console.log`, Tailwind, Gemini or server code. The only non-null assertion is `document.getElementById('root')!` in `main.tsx:7`.
- Checklist toggling maps the AST line of each task item, so fenced code and nested/numbered lists don't shift it; read-only views render disabled checkboxes.
- Tags are normalised (trim, strip `#`, lowercase, dedupe) on every write.
- Seed runs only when the data key is absent, so an emptied workspace isn't re-seeded.
- Lists have empty states; screens have loading and error states (`loading && !data` keeps content mounted during refreshes).
- CodeMirror is lazy-loaded and the editor is theme-synced via tokens.

Not checked in this pass: colour contrast per theme, the mobile layout below 900 px, and keyboard focus order. These are planned for the Phase 6 accessibility audit unless you want them now.

## Step 0.3 status

| Finding | Status | Commit |
|---|---|---|
| M9 tests | Done — Vitest + 38 tests | `fc3488d` |
| H1 silent flush failures | Fixed — error toast | `f3d7fe5` |
| M1 store writes ignore `canEdit` | Fixed | `d8a3343` |
| M3 friends' emails visible to Friends | Fixed — Owner only; section hidden for Friends | `7655469` |
| M5 unreadable data breaks the app | Fixed — recovery screen with backup | `0ec99e4` |
| M7 677 kB main chunk | Fixed — 324 kB | `93bc23a` |
| M8 stale responses / loading flicker | Fixed | `3e82fb7` |
| L6 stray `eslint-disable` comments | Removed with M8 | `3e82fb7` |
| L1 "Unavailable item" while loading | Fixed — "Loading link…" | `e47c552` |
| L4, L5 AI Studio config leftovers | Removed | `b08a808` |
| L7 hard-coded code-block colours | Fixed (whiteboard `#FFFFFF` left for Phase 4) | `d25ad3a` |
| L8 theme save errors ignored | Fixed | `05ce9f5` |
| L10 README | Updated | `fab4631` |
| M2 page tokens revive with topic | Fixed | `c5cdc5b` |
| M4 `shareToken` sent to Friends | Fixed — Owner-only tokens and Share controls | `2a126ac` |
| Spec Q2 "Unavailable item" everywhere | Fixed | `ea1a4db` |
| L2 search-by-content oracle | Fixed | `56e78b5` |
| Spec Q4 preview writes progress | Fixed | `2cac165` |
| M6, L3, L9, spec Q7–Q10 | Decided — see [Deferred items](#deferred-items-decided-scheduled-for-later-phases) | — |

## Phase 4 handover — whiteboards (done, merged in `502173e`)

**Start condition:** branch `phase4-whiteboards` off `main` only **after** the Owner merges the Step 0 PR.

Research done in Step 0: `@excalidraw/excalidraw@0.18.1` declares `react ^19.0.0` as a peer. The package is ~47 MB unpacked, with 14 MB of fonts (13 MB is the CJK font Xiaolai). Its font loader lists `window.EXCALIDRAW_ASSET_PATH` first and `https://esm.sh/...` as the last `@font-face` source, so a missing local font silently falls back to the CDN. The bundle also contains URLs for libraries.excalidraw.com, collab/AI backends, Firebase and embed hosts.

Decisions:

1. Branch `phase4-whiteboards` off `main` after the Step 0 PR is merged.
2. Image tool **off** until Supabase Storage. Library browser **hidden**. Embeds **disabled**. No external links or iframes.
3. Self-host **all** fonts, including CJK. **Zero requests to esm.sh or any CDN is a hard requirement.** Copied assets are git-ignored and generated at build time.
4. Scene size guard: warn the Owner when a board's saved scene exceeds ~1 MB (localStorage limit until Supabase).
5. The Excalidraw chunk loads only on `/boards` routes; report its chunk sizes in step 1.
6. The 6-step plan below is approved; step 1 is a **hard gate** — if React 19 shows runtime problems, stop and report.

Saving goes through `DataStore` (still `LocalStorageStore`; no IndexedDB in this phase). Stay within the zero-cost constraint. Hosting is now decided: Vercel Hobby with preview deploys per branch; `vercel.json` (SPA rewrite, `buildCommand: npm run build` so the font copy and check always run) is the only host-specific file.

| Step | Work | Verify |
|---|---|---|
| 1 | Install `@excalidraw/excalidraw@0.18.1`; mount it on a throwaway route | Renders and edits under React 19 with no console/runtime errors; `npm run build` passes; report chunk sizes. **Gate.** |
| 2 | `updateWhiteboard` / `deleteWhiteboard` in a new `whiteboardMutations.ts` with `canEdit` checks, `forViewer`, share-token clearing; scene round-trip | Store tests: permissions, tokens, save → reload |
| 3 | `scripts/copy-excalidraw-assets.mjs` run before `dev`/`build` → `public/excalidraw-assets/` (git-ignored); `window.EXCALIDRAW_ASSET_PATH` from `import.meta.env.BASE_URL`; image tool off, library browser hidden, embeds rejected | Browser test drawing text in every font (incl. CJK): zero requests except the app origin and Google Fonts |
| 4 | `/boards` list: title, linked topic ("Unavailable item" if hidden), relative time; Owner New/Delete; empty state | Browser check as Owner and Friend |
| 5 | `/boards/:id`: lazy canvas; top bar (title, linked topic/page, Export PNG, visibility, Owner-only Share); ~800 ms debounced autosave skipping unchanged scenes, flush on unmount/`beforeunload` with error toast; view-only for Friends; light/dark from theme; drop the hard-coded `#FFFFFF`; >1 MB scene warning | Autosave survives reload; no edit/Share controls for Friends; PNG downloads; theme switches; size warning fires |
| 6 | README + this file; rerun the Friend/anonymous leak check including boards | Leak check clean; network shows only app origin + Google Fonts |

### Phase 4 status

Step 1 gate **passed**. Steps 2–6 **done**. Open item 2 done; items 1, 3 and 5 are scheduled for later phases. PR `phase4-whiteboards` → `main` is open for the Owner to review and merge.

- `@excalidraw/excalidraw@0.18.1` installed (exact pin). `main` merged in (bun.lock removed); `package-lock.json` regenerated with `npm install`; `npm ci`, lint and the 54 tests pass.
- **React 19:** checked on a throwaway route (`/boards/__spike`, since removed) in both the production build and the dev server (StrictMode). Rendering, drawing (rectangle, ellipse, freedraw, text), moving, recolouring, undo/redo, text editing, delete, main menu, context menu, theme toggle, Mermaid dialog + insert and the export dialog all worked. **No React or Radix warnings or errors.** `@radix-ui/react-tabs@1.0.2` (nested under Excalidraw) still declares React `^16.8 || ^17 || ^18`, so `npm ls` flags it "invalid". Its only use is the Mermaid / text-to-diagram dialog, which opened and inserted without errors. `@radix-ui/react-popover@1.1.6` (colour pickers) supports React 19.
- Console errors seen, none from React: (1) the Excalifont font request to `esm.sh`, which this sandbox blocks — expected until step 3 self-hosts the fonts; (2) `Permissions policy violation: unload` — Excalidraw registers a `window` `unload` listener, which this Chromium blocks; it's harmless.
- **Build:** passes. The Excalidraw route chunk is 1,088 kB (343 kB gzip) plus a 1,821 kB (744 kB gzip) lazy chunk (inlined font-subsetting WASM), plus lazy Mermaid chunks (`mermaid-parser.core` 677 kB, `dist` 706 kB, `cytoscape` 441 kB, `katex` 258 kB, ~25 diagram chunks) and 57 locale chunks. The main chunk stays at 327 kB. In the browser run, visiting `/`, `/notes`, `/snippets`, `/settings` and `/boards` requested **no** Excalidraw, Mermaid or KaTeX chunks; they load only on the Excalidraw route.
- **`npm audit`:** 12 findings (9 high, 1 moderate, 2 low), all from Excalidraw's runtime tree via `@excalidraw/mermaid-to-excalidraw`: `lodash-es@4.17.21` (via chevrotain/langium/`@mermaid-js/parser`, pinned exactly by chevrotain), `katex@0.16.47` (via mermaid), and `nanoid@3.3.3`/`4.0.2` (pinned exactly by Excalidraw and mermaid-to-excalidraw). `npm audit fix` without `--force` changes nothing; `--force` would downgrade to Excalidraw 0.17.6. None is reachable with untrusted input in this app.

#### Open items

| # | Item | When |
|---|---|---|
| 1 | Full CSP (incl. `font-src 'self' https://fonts.gstatic.com`) as Vercel security headers in `vercel.json`; handle the esm.sh console noise then (see [CSP](#csp)). Until then `postbuild` fails the build if any Excalidraw font is missing from `dist/`, so the esm.sh fallback is never needed | Done in PR 9a (noise accepted, see [PR 9a status](#pr-9a-status-built)) |
| 2 | Re-measure saved text after fonts load (the step 3 browser test saw clipped widths on text inserted before its font loaded) and check for clipping | Done — `2387362` |
| 3 | Excalidraw's font-subsetting worker fails in the production build and falls back to the main thread (slower export on big boards); investigate | PR 9b (time-boxed). Since 9a the CSP blocks subsetting altogether (it needs `'unsafe-eval'`), so a fixed worker would not run either |
| 4 | On any Excalidraw upgrade, recheck: the `WhiteboardCanvas.module.css` selectors that hide Library / Mermaid / Web Embed and the external links (main-menu socials group, Help dialog buttons); that `canvasActions.loadScene` / `clearCanvas: false` still hide **Open** and **Reset canvas** (and Ctrl+O); that the Ctrl/Cmd+Backspace/Delete reset shortcut is still blocked (`WhiteboardCanvas.tsx`); and the copied `isMaybeMermaidText` pattern | Every Excalidraw upgrade |
| 5 | Board screen layout below 900 px (top bar wrapping, canvas height) | PR 9 (polish) |

#### Step 1 decisions (Owner)

| # | Decision | When |
|---|---|---|
| 1 | Hide the "Mermaid to Excalidraw" tool. Also verify that pasting Mermaid text onto the canvas does not trigger conversion; if it does, block it. | Step 3 |
| 2 | Add npm `overrides`: `lodash-es` → `^4.18.1`; nested `nanoid` → `^3.3.18` (Excalidraw's `3.3.3`) and `^5.1.16` (mermaid-to-excalidraw's `4.0.2`). Then rerun tests, the browser check and `npm audit`. | Step 2 |
| 3 | **Accepted risk:** audit findings 11–12, `katex@0.16.47` (via `mermaid@11.17.2`). Low severity, reachable only through the hidden Mermaid tool, Owner-only. **Do not override `katex`** (mermaid expects `^0.16`). | — |
| 4 | Step 2 approved. | Done |

#### Step 2 results

- **Store:** `updateWhiteboard` / `deleteWhiteboard` (`whiteboardMutations.ts`) go through `assertCanEdit` (`canEdit`), so Friends, anonymous viewers and non-owning owners are rejected and nothing is written. Entering `link` issues a share token, edits keep it, leaving `link` clears it; reads strip it for non-owners via `forViewer`. Changing the topic drops the linked page unless it belongs to the new topic (same rule as notes); `null` clears either link. The scene is stored as-is and round-trips through JSON.
- **Tests:** 5 new store tests (permissions, share tokens, save → reload of a scene with Unicode/CJK text, topic/page consistency, delete kills the share link). 59 tests pass; lint and build pass; main chunk unchanged at 327 kB.
- **Overrides** (decision 2): `lodash-es` → `^4.18.1` (resolves 4.18.1); Excalidraw's `nanoid` → `^3.3.18` (resolves 3.3.20, deduped with postcss); mermaid-to-excalidraw's `nanoid` → `^5.1.16` (resolves 5.1.16). The stale nested `nanoid@3.3.3` lock entry had to be removed for the override to apply. `npm ls` reports no invalid packages after a clean `npm ci`.
- **`npm audit`:** 12 findings → **4 low**. All lodash-es and nanoid advisories are gone (the chevrotain/langium/`@mermaid-js/parser` chain, `nanoid`, and their Excalidraw parents). What remains is one advisory, GHSA-238p-pmpm-9mq7 in `katex@0.16.47`, reported on `katex` and its three parents (`mermaid`, `@excalidraw/mermaid-to-excalidraw`, `@excalidraw/excalidraw`) — the accepted risk in decision 3.
- **Browser check with the overrides** (dev server, StrictMode, throwaway page since removed): rectangle, ellipse, freedraw, text, move, recolour, text edit, undo/redo, delete, main menu, context menu, theme toggle, export dialog, and Mermaid parse + insert (a flowchart became 9 elements; element ids normal) all worked, confirmed through the Excalidraw API's scene elements. **No React or runtime errors.** Console still shows only the expected `esm.sh` font failure (fixed by step 3) and the harmless `unload` permissions-policy message.

#### CI

`npm audit --audit-level=moderate` runs after `npm ci`, so a lockfile regression (e.g. the old `nanoid` coming back) fails the PR. The 4 low katex findings pass; the pre-override lockfile fails it.

#### Step 3 results

- **Self-hosted fonts:** `scripts/copy-excalidraw-assets.mjs` runs as `predev` / `prebuild` and copies `@excalidraw/excalidraw/dist/prod/fonts` (all 9 families incl. CJK Xiaolai, 234 files, 14 MB) to the git-ignored `public/excalidraw-assets/fonts/`; Vite copies them into `dist/`. `WhiteboardCanvas.tsx` sets `window.EXCALIDRAW_ASSET_PATH = BASE_URL + 'excalidraw-assets/'` at module load, before any font is requested.
- **Locked-down canvas (`WhiteboardCanvas`):** `UIOptions.tools.image = false`, `validateEmbeddable={false}` (every URL rejected; pasted video URLs become text), `aiEnabled={false}` (hides Text to diagram, magic frame and the command-palette Mermaid entry). Excalidraw 0.18.1 has no props for the rest, so `WhiteboardCanvas.module.css` hides by selector: the Library button, the Library tab + panel in the sidebar (still opened by Ctrl+F search), the More tools "Web Embed" and "Mermaid to Excalidraw" items (they share a test id), and the empty "Generate" heading. The command palette isn't mounted (Excalidraw only renders it if the host passes `<CommandPalette />`). Selectors must be rechecked on any Excalidraw upgrade.
- **Mermaid paste:** pasting Mermaid text **did** convert it into a diagram (Excalidraw's paste handler calls `parseMermaidToExcalidraw` on anything matching `isMaybeMermaidDefinition`). Blocked: `onPaste` returns `false` for such text and shows a toast. `src/utils/mermaidText.ts` mirrors Excalidraw's detection (not exported), with tests; ordinary text still pastes.
- **Browser test** (dev server and a production build of a throwaway page, since removed): text in all 8 drawing families (Virgil, Helvetica, Cascadia, Excalifont, Nunito, Lilita One, Comic Shanns, Liberation Sans; CJK falls back to Xiaolai, the UI uses Assistant) with Chinese, Japanese and Korean plus emoji, both via the API and typed; all fonts loaded from the app origin with none in error; SVG export embedded 15 fonts as `data:` URLs with no external URLs. **Requests went only to the app origin and `fonts.googleapis.com`** — zero to esm.sh or any other CDN, no failed requests, no Mermaid/KaTeX chunks loaded. No visible external links (the library's libraries.excalidraw.com link is unreachable).
- Console: the harmless `unload` permissions-policy message, and in the production build `Failed to use workers for subsetting, falling back to the main thread` — the font-subsetting worker can't start from Vite's bundled chunk, so export subsetting runs on the main thread (export still works, just slower on big boards).
- Excalidraw always lists esm.sh as the last `@font-face` source, so a missing local font would fall back to the CDN. The `postbuild` font check (see [CSP](#csp)) guards against that.

#### CSP

A `font-src 'self' https://fonts.gstatic.com` `<meta>` CSP was added (`4a6854a`) and then **removed** by Owner decision (`30f90bd`) because of the console noise below. Replacement: `scripts/check-excalidraw-assets.mjs` runs as `postbuild` (so CI's `npm run build` fails) and checks every file under Excalidraw's `dist/prod/fonts` is in `dist/excalidraw-assets/fonts` (tested: one font removed → exit 1; whole folder removed → exit 1). The full CSP is now a Vercel header (PR 9a, see [PR 9a status](#pr-9a-status-built)); the `postbuild` check stays. Findings from the trial (the board preview and its `data:` fonts came later, in PR 6):

- **`data:` not needed:** with the CSP on, `exportToSvg`, `exportToBlob` (PNG) and the Excalidraw export dialog (preview, PNG, SVG) raised **zero** violations. The exported SVG does embed fonts as `data:` URLs, but they're only parsed when the SVG is opened elsewhere; rendering that SVG inline inside this app would be blocked.
- **Side effect:** every board load logs ~230 console errors `Loading the font 'https://esm.sh/…' violates … font-src`. Chrome CSP-checks every URL in each `@font-face` `src` list when Excalidraw registers its fonts, including the unused esm.sh fallbacks. **No request leaves the browser** (without the CSP the same load makes zero esm.sh requests), and every font still loads from the app origin. Noise only.
- **Nothing else affected:** Google Fonts (Inter, JetBrains Mono) load; CodeMirror renders and types; Markdown images by URL render (`img-src` is not restricted); no violations outside the esm.sh list.

#### Step 4 results

`WhiteboardsListPage` (`/boards`): title, visibility badge, linked topic (`UNAVAILABLE_ITEM_LABEL` if the viewer can't see it), "Updated <relative time>". "New board" for the Owner (`isOwner`), Delete per row behind a confirm modal (`canEdit`). Empty states for Owner and Friend.

#### Step 5 results

- **`WhiteboardPage`** (`/boards/:id`, own 7 kB chunk; `WhiteboardCanvas` + Excalidraw load lazily behind a "Loading canvas…" fallback). Missing or hidden boards show the generic "Not available" with no title.
- **Top bar.** Owner: title input (saved on blur/Enter), topic select, page select (pages of that topic), Export PNG, `VisibilitySelect`, Share (copies `/s/<token>` when `link`, as on snippets), save status. Friend: title, topic / page as links or "Unavailable item", Export PNG, `VisibilityBadge`. Export uses `exportToBlob` + a download link (Excalidraw's own dialog uses the File System Access picker).
- **Autosave** (`sceneAutosave.ts`, unit-tested). `onChange` fires on selection, scroll and hover too, so a save is scheduled only when the sum of element versions or the background changes, compared against the **saved** scene. 800 ms debounce; deleted elements are dropped; scene = `{ elements, appState: { viewBackgroundColor } }`. Flushes on unmount (leaving the board) and `beforeunload`; a failed save shows a toast, keeps the scene pending and retries on the next change. Each save runs as the viewer who made the edit, so toggling "Viewing as Friend" mid-debounce can't fail it. One toast per visit when the scene passes 1,000,000 chars.
- **Friend view-only:** `viewModeEnabled` (no toolbar), and the page never saves for a non-editor.
- **Menu lockdown:** `UIOptions.canvasActions` `loadScene: false` and `clearCanvas: false` hide **Open** and **Reset canvas** (Ctrl+O also does nothing). Excalidraw still opens the reset confirm on Ctrl/Cmd+Backspace/Delete regardless of that option, so `WhiteboardCanvas` stops that key in a window capture listener outside text fields (plain Delete still deletes the selection). Excalidraw's external links were still visible (main menu: GitHub, X, Discord; Help dialog: docs, blog, GitHub issues, YouTube), against Phase 4 decision 2; they're hidden by selector (the Help dialog renders on `<body>`, so that rule is global).
- **Theme:** Excalidraw `theme` is `light` for Cyber Blueprint and `dark` otherwise; its own theme toggle is hidden because the prop is set. New and seeded boards no longer store `#FFFFFF`; Excalidraw's default canvas is inverted in dark mode. A board saves whatever background Excalidraw reports, which is `#ffffff` unless the Owner picks another, so it still looks right after a theme switch.
- **Text re-measure (open item 2)** (`textRemeasure.ts`, unit-tested; the trigger is created during render so it sees Excalidraw's first `onChange`): `WhiteboardCanvas` re-runs `restoreElements(…, { refreshDimensions: true, repairBindings: true })` on `document.fonts` `loadingdone` and once the first scene with text arrives (fonts loaded by an earlier board fire no event). It doesn't bump versions, so opening a board doesn't save; the corrected width is saved with the next edit. Test: a saved text with `width: 5` came back as 270 on a fresh load and after in-app navigation; a control build without the fix kept 5 in both cases.
- **Browser check** (production build and dev/StrictMode). Owner: create, edit → "Saving…" → "Saved"; survives reload; opening or reloading without edits writes nothing; flush on leave and on reload; rename; topic + page link; `link` visibility + Share copy; PNG download (valid PNG); dark/light/dark canvas across the three themes; 1.18 MB scene → warning toast. Friend login **and** Owner "viewing as Friend": top bar has only title, links and Export PNG; Excalidraw in view mode; draw/delete attempts write nothing; PNG export works; a board on a private topic shows "Unavailable item / Unavailable item"; a private board shows "Not available"; no private titles anywhere in the page HTML. Anonymous `/s/<board token>` and an invalid token: Phase 5 placeholder, no titles. Requests: app origin, `fonts.googleapis.com`, `fonts.gstatic.com` only. No console errors apart from the known `unload` permissions-policy message (and, during the CSP trial, the noise above).
- **Unit tests** (14 new, 75 total): autosave skips scenes equal to the saved board, saves a first change that is a real edit, treats the canvas default background as unchanged, ignores selection/scroll-only `onChange`, debounces to one save of the latest scene without deleted elements, flushes synchronously on leave and only once, saves as the editing viewer, retries a failed save, warns once over 1 MB; `readScene` tolerates junk; re-measure calls `restoreElements` with `refreshDimensions` + `repairBindings` and `CaptureUpdateAction.NEVER`, skips scenes without text, fires on every `loadingdone` while listening and once after `fonts.ready` for the first scene with text. Mutation check: a first-`onChange` baseline, no skip-unchanged, no debounce reset and no retry each make tests fail. What the unit tests can't show (real font measurement) is covered by the browser run.
- **Tests:** 61 pass (unchanged); autosave and re-measure are covered by the browser run only.

#### Step 6 results

- README updated for Phase 4 (status, folder map, build scripts, limitations).
- **Full leak check** (production build, headless Chromium). Fixtures added on top of the seed: a private board, a `friends` board linked to a private topic + page, a `link` board, and a `friends` note whose Markdown links to the private board and the private page. The script derives every title a Friend must not see from the stored data with the SPEC rules (page = stricter of topic and page): 6 titles (1 topic, 2 pages, 1 note, 1 snippet, 1 board). For each viewer it visited **28 routes** — `/`, `/notes`, `/snippets`, `/boards`, `/shared`, `/settings`, an unknown route, and the direct URL of every topic, page, note, snippet and board (plus a missing board) — and ran **12 quick searches**, checking the full page HTML (text, `title`/`aria-label`, `<option>` labels) and visible text.
  - **Friend login:** no private titles anywhere.
  - **Owner "viewing as Friend":** no private titles anywhere.
  - **Anonymous:** all 5 share links in the data plus an invalid token: no titles of any item (Phase 5 placeholder).
  - **Positive control (Owner):** all 6 titles found.
  - Requests: app origin, `fonts.googleapis.com`, `fonts.gstatic.com` only; no console or page errors.


## Phase 5+ plan (decided 2026-11-30)

Supersedes the earlier Supabase plan, which had Friend accounts. `docs/SPEC.md` holds the rules ("Roles and visibility") and the PR order. The Friend model described above is still how the code works until PR 5b.

### Owner decisions

| # | Decision |
|---|---|
| D1 | Sharing is link-only. No friend accounts: GitHub OAuth, the friends allowlist, `friends` and `profiles` tables, the "Viewing as Friend" switch and `/shared` are removed. Visibility is `private` \| `link`; existing `friends` items migrate to `private`. `permissions.ts`, its tests and the leak check change to match (PR 5b). |
| D2 | Only the Owner signs in, by magic link (Supabase built-in email; it delivers to project team members only, 2 per hour). **Sign-ups are never open** (order changed 2026-12-01): sign-ups off → Owner user created in the dashboard → `app_owner` row → flag on Production → magic-link sign-in. The app sends `shouldCreateUser: false`. No sign-up hook. The Owner is the `app_owner` row. |
| D3 | Sharing unit = a whole topic: one link opens a read-only topic view with page navigation; private pages stay hidden. The view also lists the topic's snippets and boards that are themselves `link`. Notes are never shown. Single-item links remain for snippets and boards. Rotating a link kills the old one. `get_shared` returns display fields only. |
| D4 | Progress for share-link viewers: deferred (e.g. in the viewer's own browser). Owner progress unchanged. |
| D5 | PR order 5a → 5b → 5c → 6 → 7 → search/settings → polish; each PR branched fresh from `main` after the previous merges. After PR 6 the order is D9. |
| D6 | PR 6 Notion-like editor: Markdown stays the stored format; compare Milkdown, TipTap + Markdown extension, BlockNote (round-trip, React 19, bundle, licence); no paid add-ons. Scope updated 2026-12-02 (D7). |
| D7 | PR 6 scope: inline page editing (no split view); "/" menu with headings, lists, checklist, code, table, callout, divider, image, /page (new private page in the same topic + link; pages stay flat), /snippet (embed or link), /whiteboard (minimized read-only preview or link, per block); raw-Markdown toggle; Import .md (replace or append) on a page; embeds stored as a Markdown tag with item id + mode; share pages show an embed only if that item is itself shared. See [PR 6 scope](#pr-6-scope-decided-2026-12-02). |
| D8 | PR 6 build decisions (2026-12-02): **Milkdown** (`@milkdown/kit` 7.23.1, exact). Embeds of `link` items from **another topic** show "Unavailable item" on share pages (no SQL change). The notes toolbar is removed (slash menu + shortcuts). Round-trip bar: same mdast and a byte-stable second pass for any Markdown; **byte-exact for seed pages**. The raw-`contentMd` exposure in `get_shared` is fixed in a separate PR right after PR 6 ([S1](#s1-raw-markdown-in-the-share-bundle-fixed-in-pr-6b)). |
| D10 | PR 7 decisions (2026-12-03): images follow "currently shared", not the share token (after a rotation an old viewer who kept a file name can still sign it while the page stays shared; names are random UUIDs; unsharing the page or removing the image ends it). Signed URLs live 1 hour. The local demo keeps images in a separate key, capped at about 3 MB. The weekly backup holds no image files (accepted); **export images** joins PR 8. |
| D12 | PR 9 decisions (2026-12-03): polish in three PRs, each off `main` after the previous merges: **9a** security headers, **9b** share page and UX fixes, **9c** responsive, accessibility and docs. The CSP stays strict and the esm.sh font-fallback console noise is accepted and documented. `connect-src` and `img-src` name the exact Supabase host `pbafojwddacdyovrllxy.supabase.co`, plus `data:` and `https:` images (images by URL). The Cyber Lab light theme is dropped; Cyber Blueprint is the light theme (SPEC fixed in 9c). On share pages, the content's first heading is hidden when it matches the page title (display only, 9b). |
| D11 | PR 8 decisions (2026-12-03): Postgres full-text prefix search as primary; when it returns fewer than 5 results, an escaped `ILIKE` substring match adds lower-ranked "partial matches" (no `pg_trgm`). Board text is searched. Import images under their original names, skipping existing ones. Markdown export uses relative image paths; the JSON export drops share tokens. An Owner-only `database_size()` with explicit revokes. |
| D9 | Revised order after PR 6 (2026-12-02, replaces 6b → 7 → 8 → 9): **6a-fix** Create new in the editor pickers → **6b** security S1, before any share link is sent → **6c** layout (icon-rail sidebar, page switcher in the heading, completion icon by the title) → **6d** inline notes anchored by quote + prefix/suffix in `notes.anchor` (page Markdown never changed) → **7** images in Storage, then search and settings, then polish last. Scope of each: `docs/SPEC.md` → "Revised order after PR 6"; summary in [Roadmap after PR 6](#roadmap-after-pr-6-decided-2026-12-02). |

### PR 5a — schema, RLS, share functions, tests (app unchanged)

Branch `phase5a-supabase-schema`. Merging to `main` lets the Supabase GitHub integration apply the migrations to the production project. No app code, no new npm dependency.

**Files**

- `supabase/config.toml` — from `supabase init`, for the local stack and CI only. `[auth] enable_signup = false` and `site_url = "http://localhost:3000"`.
- `supabase/migrations/<ts>_core_schema.sql` — tables, constraints, indexes, `updated_at` triggers, grants, RLS on.
- `supabase/migrations/<ts>_owner_rls.sql` — `is_owner()` and the policies.
- `supabase/migrations/<ts>_share_links.sql` — share-token trigger, `get_shared`, `get_shared_board`.
- `supabase/tests/*.test.sql` — pgTAP (`supabase test db`).
- `supabase/api-check/fixture.sql` + `supabase/api-check/api-check.mjs` — real HTTP checks against the local stack (Node built-in `fetch` + `node:test`, no dependency).
- `.github/workflows/ci.yml` — new `supabase` job.
- README + this file.

**Tables** (all `public`, RLS enabled, timestamps `timestamptz not null default now()`)

| Table | Columns | Notes |
|---|---|---|
| `app_owner` | `singleton boolean pk default true check (singleton)`, `owner_id uuid not null unique → auth.users` | One row, inserted by the Owner in the SQL Editor. No grants to `anon`/`authenticated`. |
| `topics` | `id uuid pk`, `owner_id uuid not null default auth.uid() → auth.users`, `name`, `description`, `color` (`#RRGGBB` check), `icon` (6-value check, nullable), `sort_order int`, `visibility` (`private`\|`link`), `share_token uuid unique null`, `created_at`, `updated_at` | Check: `(visibility = 'link') = (share_token is not null)`. |
| `pages` | `id`, `owner_id`, `topic_id → topics on delete cascade`, `title`, `content_md`, `sort_order`, `visibility`, timestamps; `unique (topic_id, id)` | No share token: pages are shared only through their topic. |
| `notes` | `id`, `owner_id`, `title`, `content_md`, `tags text[]`, `topic_id → topics on delete set null`, `page_id → pages on delete set null`, `(topic_id, page_id) → pages (topic_id, id) on delete set null (page_id)`, timestamps | No `visibility`/`share_token` (Q-A). |
| `snippets` | `id`, `owner_id`, `title`, `language`, `code`, `description`, `tags text[]`, `topic_id → topics on delete set null`, `visibility`, `share_token`, timestamps | Same token check as topics. |
| `whiteboards` | `id`, `owner_id`, `title`, `scene jsonb`, `topic_id`, `page_id` (FKs as notes), `visibility`, `share_token`, timestamps | Same token check. The composite FK keeps a board's page inside its topic. |
| `progress` | `user_id uuid default auth.uid() → auth.users`, `page_id → pages on delete cascade`, `completed_at`; pk `(user_id, page_id)` | Owner only. |

The delete behaviour matches `applyDeleteTopic` / `applyDeletePage`: deleting a topic deletes its pages and their progress and unlinks notes, snippets and boards; deleting a page unlinks `page_id` only. Page order may keep gaps (positions are computed by sort). FK columns get indexes. Existing ids (`crypto.randomUUID()`) fit `uuid`, so internal Markdown links survive the import.

**Grants** (auto-grant is off): `revoke all on all tables in schema public from anon, authenticated`; `grant select, insert, update, delete` on the six data tables `to authenticated`; nothing on any table `to anon`. `alter default privileges in schema public revoke execute on functions from public`; every function is `revoke … from public` and then granted explicitly.

**Functions** (all `set search_path = ''`)

| Function | Kind | Execute | Purpose |
|---|---|---|---|
| `is_owner() returns boolean` | `sql stable security definer` | `authenticated` | `auth.uid()` is in `app_owner`. Used by policies; PR 5b calls it to show "No access". |
| `set_updated_at()` | trigger | — | `updated_at = now()` on update. Inserts keep the supplied timestamps (the import keeps history). |
| `manage_share_token()` | trigger, before insert/update on topics, snippets, whiteboards | — | Not `link` → token null. Insert as `link` → new token (a client-supplied value is ignored). Entering `link`, or an update setting the token to `null` while `link` (= **rotate**) → new token. Any other token change → error. |
| `get_shared(p_token text) returns jsonb` | `plpgsql stable security definer` | `anon`, `authenticated` | Non-UUID or unknown token → `null`. **Topic token** (topic is `link`): `{kind:'topic', topic:{name, description, color, icon, updatedAt}, pages:[{id, title, contentMd, order, updatedAt}] (link pages, by order), snippets:[{id, title, language, code, description, tags, updatedAt}] (link, same topic), boards:[{id, title, pageId (only if that page is listed, else null), updatedAt}] (link, same topic)}`. **Snippet token**: `{kind:'snippet', snippet:{title, language, code, description, tags, updatedAt}}`. **Board token**: `{kind:'whiteboard', board:{title, scene, updatedAt}}`. Never: notes, owner ids, visibility, tokens, topic ids, hidden items. Since PR 6b, `contentMd` and `description` pass through `share_sanitize_md`. |
| `share_sanitize_md(md text, pages text[], snippets text[], boards text[]) returns text` | `plpgsql immutable` (invoker) | nobody (`get_shared` only) | PR 6b, [S1](#s1-raw-markdown-in-the-share-bundle-fixed-in-pr-6b): rewrites internal links in `contentMd` and snippet `description` to what the share page shows. Helpers `share_md_matches`, `share_md_item`, `share_md_link`, same grants. Twin of `sanitizeSharedMarkdown` in `src/utils/internalLinks.ts`. |
| `get_shared_board(p_token text, p_board_id uuid) returns jsonb` | same | `anon`, `authenticated` | `{title, scene, updatedAt}` for a `link` board in the `link` topic that the token opens, else `null`. Keeps scenes out of the topic bundle. |

**Policies** — one `for all to authenticated` policy per table. Nothing for `anon`; anonymous reads happen only through the two functions.

| Table | `using` and `with check` |
|---|---|
| `topics`, `notes`, `snippets`, `whiteboards` | `owner_id = (select auth.uid()) and (select public.is_owner())` |
| `pages` | same, and on write the topic must belong to the same owner (`canViewPage` requires owning both) |
| `progress` | `user_id = (select auth.uid()) and (select public.is_owner())` |
| `app_owner` | RLS on, no policy, no grants |

A signed-in non-owner (possible only before sign-ups are turned off) sees zero rows and every write fails.

**Tests**

pgTAP (`supabase/tests/`). Each file runs in a rolled-back transaction, creates its own auth users and switches to `anon` or to `authenticated` with `request.jwt.claims` (this is how the Data API applies RLS):

- `00_structure` — every `public` table has RLS on; `anon` has no table privilege anywhere; `authenticated` has none on `app_owner`; only `get_shared*` are executable by `anon`; every `security definer` function has `search_path` set.
- `10_owner_rls` — Owner CRUD on all six tables. Stranger: 0 rows from each, inserts raise 42501, updates and deletes change nothing (re-read as Owner). Anon `select` raises permission denied. Owner can't insert or change `owner_id`/`user_id` to someone else. No one can read or write `app_owner` through these roles.
- `20_share_tokens` — the insert/enter/leave/rotate/forge cases of `manage_share_token`; an old token returns `null` after a rotate or after leaving `link`.
- `30_get_shared` — as `anon` and as a stranger: the topic bundle holds only `link` pages, snippets and boards of that topic, and no notes. Its JSON text contains no fixture marker of any private item (`PRIVATE-…` titles and bodies). Exact key sets. A board's `pageId` is `null` when its page is private. A `link` snippet in a private topic is missing from the topic bundle but opens by its own token. Bad input returns `null` without an error. `get_shared_board` refuses boards that are private, from another topic, or reached with a wrong token.
- `40_deletes` — topic and page delete behaviour as above; the composite FK rejects a board whose page is in another topic.

API check: `api-check.mjs`, run after `psql -f fixture.sql` loads an Owner, a stranger (password users, local stack only), `app_owner` and marked data. Over HTTP:

- anon `GET /rest/v1/<table>` is refused for every table;
- the stranger gets `[]` everywhere, and a `POST` is refused;
- the Owner gets every row (positive control);
- anon `rpc/get_shared` returns the expected shape, with no `PRIVATE-` marker anywhere in the body;
- anon `rpc/is_owner` is refused.

**CI job `supabase`** (on PRs to `main`, alongside `check`), all steps on GitHub's free runners for a public repo:

- `supabase/setup-cli` at a pinned version;
- `supabase start` excluding the services 5a doesn't need (Studio, Storage, Realtime, imgproxy, mail, edge runtime, logs);
- `supabase db lint`;
- `supabase test db`;
- the fixture and `node --test supabase/api-check/api-check.mjs`.

**No secrets needed:** it uses the local stack's built-in keys, read with `supabase status -o env` and never stored. It never touches the hosted project. Docker isn't running in the Claude cloud container, so CI is the gate for these tests.

#### 5a status (built)

| Item | Result |
|---|---|
| Migrations | `20261130140000_core_schema.sql`, `20261130140100_owner_rls.sql`, `20261130140200_share_links.sql`. Apply cleanly on Postgres 17 (local stack, CLI 2.122.1); `supabase db lint --fail-on warning` clean. |
| pgTAP | 5 files, **119 assertions**, all pass (`00_structure` 12, `10_owner_rls` 39, `20_share_tokens` 20, `30_get_shared` 36, `40_deletes` 12). |
| Mutation check | Granting anon a notes policy, making `is_owner()` true for any signed-in user, honouring a client-supplied token, and dropping the page `visibility = 'link'` filter in `get_shared` each make the suite fail. |
| API check | 6 `node:test` cases over HTTP, all pass; refuses any non-localhost URL. |
| `npm test` | Unchanged, 75 pass (the `.mjs` check is not picked up by Vitest). |
| CI | New `supabase` job; results in the PR. |

Notes from building it:

- In `config.toml`, `[auth.email] enable_signup` is the **email provider** switch: turning it off disables magic links too. Sign-ups are blocked by the global `[auth] enable_signup = false` (checked: `signup_disabled`). On the hosted project the matching settings are Email provider **on** and "Allow new users to sign up" **off**.
- The pgTAP files assume an empty database (fixed ids). CI runs them before the API fixture is loaded; locally run `supabase db reset` first.
- PostgREST refuses `DELETE` without a filter (safe-update guard); `SupabaseStore` must always filter deletes.
- Rotating a link from the app (5b/5c) = `update … set share_token = null` on a `link` row.
- `get_shared_board` takes a `uuid` board id: a malformed id is a 400 from the API, not `null`.
- `pages.updated_at` also moves when only `sort_order` changes (reorder). Harmless: pages sort by order.

**Verify after merge:** the integration applied the migrations (Database → Migrations lists them) and changed nothing in Auth settings (Site URL unchanged). Then follow the Owner bootstrap rows of the [Config checklist](#config-checklist).

### Answered questions (Owner, 2026-11-30)

| # | Question | Decision |
|---|---|---|
| Q-A | Notes are never shared: keep `visibility`/`shareToken` on notes? | **Dropped** from notes, in the database (5a) and the app (5b). |
| Q-B | Default visibility of new pages | **`private`**, also in `link` topics. The Owner publishes each page explicitly. The database column defaults to `private`; the app changes `createPage` in 5b (today it copies the topic's visibility). Markdown import also creates `private` pages. |
| Q-C | A `link` board in a shared topic linked to a `private` page | **Shown**, with the page reference hidden (`pageId: null`). |
| Q-D | Leak check | **Committed in 5b** as `scripts/leak-check.mjs` with `playwright` as a devDependency, run in CI against local mode. |

### Repo vs decisions (fixed in PR 5b unless noted)

All rows except the last two were fixed in PR 5b; the Vercel row is handled by the flag being set on Production only.

| Where | Contradiction (before 5b) |
|---|---|
| `src/types/models.ts` | `Visibility` includes `friends`; `Role`, `Friend`, `SessionState.viewingAsRole`, `DataEnvelope.friends` |
| `src/auth/permissions.ts` (+ tests) | Friend branches; page share tokens (`canViewPageByShareToken`) |
| `src/data/seed.ts`, `envelope.ts` | Demo Friend, 8 `friends` items; schema v1 only (needs v2: `friends` → `private`, drop friends, page/note tokens) |
| `src/data/topicMutations.ts`, `noteSnippetMutations.ts`, `store.ts` | Page tokens (`withTopicShareState`), note tokens, `getFriends`, `getUsers` |
| `AuthContext.tsx`, `Sidebar.tsx`, `AppShell.tsx`, `SettingsPage.tsx`, `PageReaderPage.tsx` | Viewing-as switch, preview friend, friends list |
| `routes.tsx`, `SharedPlaceholderPage.tsx` | `/shared` route |
| `VisibilitySelect.tsx`, `VisibilityBadge.tsx`, `NewTopicModal.tsx`, `EditTopicModal.tsx` | "Friends" option |
| `README.md` | Visibility rules and Friend role |
| `docs/ARCHITECTURE.md` (sections above this plan) | Describe today's Friend-model code; rewritten in 5b |
| Vercel Preview env | `VITE_SUPABASE_*` are set on Preview. If `VITE_DATA_BACKEND=supabase` is also set there (5b), previews read and write **production** data. Recommendation: the flag on Production only. |
| `vercel.json` | No CSP yet; a future CSP must allow `connect-src https://*.supabase.co` (PR 9). |

### PR 5b status (built)

Branch `phase5b-supabase-store`, 10 commits, build and tests passing after each.

| # | Commit | What |
|---|---|---|
| 1 | link-only permissions | Owner-only `canView`/`canViewPage`; Friend branches gone |
| 2 | data model + schema v2 | `private`\|`link`; no page tokens, no note visibility; v1 → v2 migration; private new pages and imports; kind-only `getByShareToken`; UI follows the types |
| 3 | UI | Viewing-as switch, preview banner and `/shared` removed |
| 4 | auth | `getCurrentUser`/`signIn`/`signOut` on `DataStore`; sign-out; signed-out → `/signin`; No access screen; `Role` removed |
| 5 | SupabaseStore | `@supabase/supabase-js` 2.119.0 (exact) via `import()` only in Supabase mode; fail-closed flag; shared builders |
| 6 | contract tests | `supabaseStore.test.ts` in the CI `supabase` job against the local stack |
| 7 | Owner import | Settings → JSON file → validate → idempotent upserts |
| 8 | M6 | `pagehide`/`visibilitychange` flush + draft backup in all four editors |
| 9 | leak check | `scripts/leak-check.mjs` + `playwright` 1.63.0 (exact), CI `check` job |
| 10 | docs | README, SPEC (D2 order), this file |

**Verified**

- Unit: 82 Vitest tests (v1→v2 migration, private pages/imports, local sign-in/out, import validation, draft backup).
- Contract (CI, local Supabase stack): Owner sign-in through `app_owner`; server-issued/cleared/reissued tokens; private pages, reorder, Markdown import, topic delete cascades; note tags and page-leaves-topic rule; snippet/board round-trip (lists skip scenes); progress and summaries; import keeps ids and history, server issues new tokens, re-run adds nothing; a signed-in stranger gets `NotOwnerError`, empty reads, refused writes; anonymous share lookups work and tables stay closed.
- Leak check (local mode, production build): 6 anonymous `/s/` routes (all link tokens, an old page token, junk, a topic id) show no titles; 17 app routes signed out all end on `/signin` with no titles; the Owner sees every title and no "Friend" text or option; v1 `friends` data migrates and its old tokens open nothing; requests only to the app origin and Google Fonts. Mutation check: a Supabase-mode build (Supabase requests) and a removed sign-in redirect both fail it.
- Browser: local sign-out/sign-in and redirects; Supabase-mode build shows the magic-link form; a bad flag and missing keys show the error screen; M6 path in the note, page and snippet editors (failed save → hide → reload → text restored and saved → draft cleared).
- Bundle: local `dist` contains no supabase-js code; Supabase builds load a separate 216 kB (55 kB gzip) chunk on first store call.

**Not verified here**: a real magic-link round trip (needs the hosted project and email; part of the Owner's after-merge steps); M6 on boards in a browser (same `saveWithDraft` helper; the board path goes through the scene autosave); the local Supabase stack in this container (registry blob hosts are blocked), so CI is the gate for the contract tests.

### PR 5c status (built)

Branch `phase5c-share-page`, one commit per concern, build and tests passing after each.

| Area | What |
|---|---|
| Data | `getShared` / `getSharedBoard` replace `getByShareToken`. Supabase: `rpc('get_shared')` with a shape check on `kind`, `rpc('get_shared_board')` only for a UUID `boardId` (a malformed one would be a 400). Local: pure `buildSharedView` / `buildSharedBoard` in `src/data/sharedView.ts`, mirroring the SQL (same items, keys and order; a board's `pageId` only if that page is listed; never notes). |
| Links | `resolveSharedHref` (`utils/internalLinks.ts`) resolves links in shared Markdown only from the bundle: pages, snippets, boards → `/s/:token/...`; notes, the topic and hidden items → "Unavailable item", no title. `InternalLinkResolution.to` (optional); `MarkdownRenderer` links to `to ?? href`. Single snippet/board links resolve nothing. |
| UI | `features/sharing/PublicSharePage.tsx` (layout + routes) and `SharedViews.tsx`. Read-only Markdown (no `onToggleTaskLine`, so checkboxes are disabled), `CodeBlock` Copy, lazy `WhiteboardCanvas` in view mode. In view mode the canvas also turns off Excalidraw's own **Export image** and **Save to** menu items. No edit controls, no app links, no progress. |
| Host | `vercel.json`: `X-Robots-Tag: noindex` on `/s/(.*)`; security headers on every path since PR 9a. |

**Verified**

- Unit: `sharedView.test.ts` (exact keys, no `PRIVATE-` marker, `pageId` null for a private page, `null` for private, rotated, junk and empty tokens, `buildSharedBoard` refusals); `internalLinks.test.ts` (`resolveSharedHref`).
- Contract (CI `supabase` job): as anon, `get_shared` returns exact keys, only link items, no `PRIVATE-` marker, board `pageId` null; `get_shared_board` returns the scene, refuses private boards, junk tokens, a board token and a malformed id; leaving `link` kills both. Not run in this container (no Docker); CI is the gate.
- Leak check (production build, local mode): 20 anonymous share routes, each with expected `LINK-` titles or "Not available"; never `PRIVATE-` text, editable fields, live checkboxes, buttons other than Copy, links into the app, or an export item in the board menu; shared links point at `/s/:token/...`. Mutation check: putting back the export menu, linking to `href`, letting private pages into the bundle, and resolving notes each fail it.

### PR 6 scope (decided 2026-12-02)

Rules are in `docs/SPEC.md` → "PR 6 — Notion-like editor". How it meets today's code:

| Area | Today | PR 6 |
|---|---|---|
| Page editing | `PageReaderPage` reads; `?edit=1` opens `PageSplitEditor` (textarea + preview, 650 ms autosave, M6 draft backup) | The Owner edits in place in the reader; the split view is removed. Autosave and `saveWithDraft` / `onPageHide` (M6) carry over unchanged |
| Raw Markdown | Only editing mode | A toggle on the page between the block editor and a raw-Markdown textarea |
| Import | `MarkdownImportModal` on the **topic** splits a file at `## ` into new pages | New **page-level** "Import .md": replace or append that page's content (the topic-level importer stays) |
| New pages | `createPage` (private by default since 5b) | `/page` calls `createPage` in the same topic and inserts a link; no parent/child pages |
| Links to items | Internal Markdown links resolved by `resolveInternalHref` ("Unavailable item" when hidden) | `/snippet` and `/whiteboard` blocks store `{ id, mode: embed \| link }` in a Markdown tag; the resolver also gates embeds |
| Board preview | Full `WhiteboardCanvas` on `/boards/:id` only | Minimized read-only preview inside a page; must stay lazy (Excalidraw is ~1 MB) and must not load on pages without a board embed |

Those interactions were settled in D8; how they were built is in [PR 6 status](#pr-6-status-built).

### PR 6 status (built)

Branch `phase6-editor`, one commit per concern, build and tests passing after each.

**Library comparison** (npm, 2026-12-02; sizes are minified / gzip for core + GFM + history + slash + drag, React external):

| | Milkdown (`@milkdown/kit` 7.23.1) | TipTap 3.35.1 + `@tiptap/markdown` | BlockNote 0.57.0 |
|---|---|---|---|
| Markdown | remark: the same `unified` 11 / `remark-parse` 11 / `remark-gfm` 4.0.1 the reader uses | `marked` 17, a second parser | Own block model; Markdown export documented as lossy |
| UI | Own CSS Modules | Own CSS Modules | Needs Mantine (a UI kit) or shadcn + Tailwind, both ruled out |
| Size | 476 kB / 147 kB (about 108 kB gzip new; remark is shared) | 713 kB / 227 kB | 6.2 MB / 1.43 MB + 236 kB CSS |
| Licence | MIT | MIT (no Pro/Cloud) | MPL-2.0 core; `xl-*` GPL-3.0 or paid |

Proof of concept (scratch, jsdom + React 19 StrictMode): the five seed pages came back byte-exact once tables were written compact with `---` delimiters (`markdownStyle.ts`); table alignment, nested tasks, callouts, fenced languages and the embed node round-trip; StrictMode leaves one live editor; node views render through portals (no `@prosemirror-adapter/react`); the slash and block plugins work.

| Area | Built |
|---|---|
| Editor | `features/editor/MarkdownEditor.tsx` (lazy): Milkdown commonmark + GFM, history, block drag handle (hidden below 900 px), own slash menu (fixed-position listbox, `aria-activedescendant` on the editor), task toggles (click the box or Ctrl/Cmd+Enter), callout styling by decoration, placeholder. Code blocks and item blocks are node views whose React parts render through portals, so router/auth/toast context works. Markdown is serialized on every doc change (no debounce), so the existing M6 flush always sees the latest text; opening never emits a change. |
| Fidelity guard | `keepsStructure`: parse → serialize, compare mdast without positions. Content that fails opens in raw Markdown with a notice and is never rewritten; Import .md falls back the same way. |
| Field | `MarkdownField`: editor ⇄ raw textarea over one value; remounts the editor when the value changes from outside (draft restore, another note). |
| Pages | `PageInlineEditor` (was `PageSplitEditor`; autosave, `saveWithDraft`, `onPageHide` unchanged) in the reader's article column; "Edit page" button and split view removed. Import .md: ≤ 1 MB, replace (confirmed; one undoable step in the editor) or append. `/page`: `createPage` (private) in the same topic + inline link. |
| Notes | Toolbar and Write/Split/Preview removed; image by URL and whiteboards are slash commands; "Save as snippet" is a button on each code block. `markdownToolbar`, `markdownChecklist`, `NoteLinkWhiteboardModal`, the notes hook's board load, and the renderer's interactive checkbox / save-as-snippet props were only used by the old editor and are removed. |
| Snippets | Description uses `MarkdownField` (Write/Preview toggle removed). |
| Embeds | Stored as a paragraph holding only `[snippet](/snippets/<id> "embed")` / `[whiteboard](/boards/<id> "link")` (`utils/itemBlock.ts`); link text is a fixed word, never a title. `ItemEmbed` renders them; the link resolver is the only gate. `BoardPreview` draws a static SVG with `exportToSvg` (self-hosted fonts) and imports Excalidraw only when shown. |
| Share pages | `MarkdownRenderer` takes an `embedSource`; share views pass one built from the bundle (topic snippets; board scenes via `getSharedBoard` for boards of the topic). Private items, notes and `link` items of another topic show "Unavailable item". No SQL change. |
| Search | Unchanged code: `resolveLinkTextForSearch` already swaps an embed's link text for the resolved title (test added). |

**Verified**

- Unit: `roundTrip.test.ts` (seed pages byte-exact; seed notes and snippet descriptions and an all-blocks fixture keep their mdast and are byte-stable on a second pass; only mode-titled snippet/board links become blocks; a reference-style link is flagged); mutation: dropping the table handler fails 4 tests. `itemBlock.test.ts`; search test in `internalLinks.test.ts`.
- Leak check: new `LINK-embeds-page` with a link snippet, a private snippet, a link snippet of another topic, a private board, a drawn link board and a link-mode board; the anonymous view shows exactly three "Unavailable item", the snippet code and the board preview, links stay under `/s/:token`, and the Excalidraw chunk loads only on routes with a board. Mutation: removing the share page's embed source fails it.
- Browser (production build, local mode, Chromium): opening a seed page, note or snippet writes nothing; slash menu, shortcuts, task toggle, Markdown toggle, reload; `/page` creates a private page in the topic; `/snippet` and `/whiteboard` insert after the cursor and save the tag; Embed ⇄ Link toggle; Import append, replace, Ctrl+Z; a reference-link import and reopen stay in raw Markdown and unchanged; notes Save as snippet (private, language kept); Cyber Blueprint (light) and iPhone 13 width with no horizontal scroll. Only console message: Excalidraw's font-subsetting worker fallback (known, see README).

**Not verified here**: Supabase mode in a browser (the editor only calls existing `DataStore` methods: `getSnippet`, `getWhiteboard`, `getSnippets`, `getWhiteboards`, `createPage`, `updatePage/Note/Snippet`); screen-reader pass on the slash menu; touch drag (the handle is hidden below 900 px). No syntax highlighting inside the editor's code blocks (the reader and share pages keep Prism).

### Roadmap after PR 6 (decided 2026-12-02)

PR 6 is merged (#11) and checked on production. Next PRs, in order, each branched fresh from `main` after the previous merges (rules in `docs/SPEC.md` → "Revised order after PR 6"):

| PR | Scope | How it meets today's code |
|---|---|---|
| 6a-fix | Create new in the `/snippet` and `/whiteboard` pickers; richer picker rows | `EditorModals` / `MarkdownEditor` only; uses existing `createSnippet`, `createWhiteboard`, `getWhiteboard`. No schema change |
| 6b | *(built, PR open)* S1: neutralise link text naming hidden items in `get_shared` (before any share link is sent) | See [S1](#s1-raw-markdown-in-the-share-bundle-fixed-in-pr-6b) and [PR 6b status](#pr-6b-status-built) |
| 6c | *(built, PR open)* Layout: collapsible icon-rail sidebar (per-device, like the theme pref), page switcher popover in the breadcrumb, completion as a check icon by the title; page-list and "Mark as complete" cards removed; full-width content, document centred | `AppShell`, `Sidebar`, `PageReaderPage`; the collapsed flag joins `learning_hub_prefs` |
| 6d | *(merged, #15)* Inline notes anchored to a text selection (quote + prefix/suffix) in a new `notes.anchor` column; "Unanchored notes" list; notes panel becomes a drawer; never on share pages | See [PR 6d status](#pr-6d-status-built) |
| 7 | *(merged, #16)* Images in Storage, see [PR 7 status](#pr-7-status-built); then **8** search and settings (+ export images, *built, PR open*, see [PR 8 status](#pr-8-status-built)); then polish last | Unchanged from the earlier plan (PRs 7, 8, 9). Polish (9) also gets: reuse `PageSwitcher` on the share page (shared pages only, no badges/checks/+ New page); the one-frame flash of the saved sidebar state and theme on load (both prefs are read async after first paint; accepted in 6c); the share page shows a page's title twice (the page heading plus the content's own first heading, pre-existing). From 6d: on a phone the quote stays selected after adding a note, so a tap on it opens the OS selection menu instead of the note (clear the selection after adding); the "Add note" bubble and the hover card hide on scroll instead of following the text (`shortcut:` comment in `InlineNotes.tsx`). |

### PR 6a-fix status (built)

Branch `phase6a-fix-create-new`, one commit per concern.

| Area | Built |
|---|---|
| Create helper | `features/editor/createItem.ts` `createEmbeddedItem(store, viewer, input, topicId?)`: creates a **private** snippet (title, language, code) or board (title, empty scene) in the editor's topic, if any, and returns its embed block. Only existing `DataStore` methods (`createSnippet`, `createWhiteboard`). |
| Pickers | `ItemPickerModal` (`EditorModals.tsx`): "New snippet" / "New board" at the top; the inline form replaces the list in the same dialog (Back returns to it). Empty pickers show only that button. Rows: board thumbnail (each row loads its board with `getWhiteboard`, since Supabase lists skip scenes; empty board → icon) or snippet language, title, "Updated <relative time>", visibility badge. |
| New board | After insert, `MarkdownEditor` opens `WhiteboardPage` (lazy, same chunk as `/boards/:id`) full-screen in a portal over the page; `WhiteboardPage` takes optional `boardId` + `onClose` (Close button instead of the back link). Closing unmounts the board, whose autosave flushes; the store's change notice re-fetches the embed and the preview redraws. |
| Topic | Pages pass `topicId`, so new items join the page's topic and can show on that topic's share page once set to `link`. The note and snippet-description editors pass no `topicId`, so items created there have no topic (and `/page` stays page-only). |
| Fix | `BoardPreview` used to stay on "No preview" after one empty scene; the SVG host is now always mounted and the state follows each new scene (needed for the empty-then-drawn new board). |

**Verified**

- Unit: `createItem.test.ts` (private, topic kept, language normalised, embed tag, no share token; no topic; signed-out viewer refused and nothing created).
- Contract (CI `supabase` job, not run here): `createEmbeddedItem` on `SupabaseStore` creates private items with the topic, no token, and they stay out of the link topic's `get_shared` bundle.
- Browser (production build, local mode, Chromium): `/snippet` → New snippet → embed shows the code; `/whiteboard` → New board → overlay → draw a rectangle → Close → the embed's preview shows it; stored snippet and board are private, in the topic, without a token; both tags are in the page Markdown; reload keeps everything; a drawn board shows a thumbnail in the picker; with no snippets or boards both pickers show only the Create button; iPhone 13 width without horizontal scroll; requests only to the app origin and Google Fonts. Only console message: Excalidraw's `unload` permissions-policy notice, also on a plain `/boards/:id`.
- Leak check passes (21 share routes, 21 app routes).

**Not verified here**: Supabase mode in a browser (the local Supabase stack could not be started in this container; the data path is covered by the contract test in CI). Focus is not trapped inside the board overlay (Excalidraw manages its own focus; Esc stays with Excalidraw, so closing is the Close button).

### PR 6b status (built)

Branch `phase6b-share-sanitize`, one commit per concern. Fixes [S1](#s1-raw-markdown-in-the-share-bundle-fixed-in-pr-6b) with option 1 (neutralise in `get_shared`), decided 2026-12-03.

**Rule: the share payload contains only what the share page shows.** The renderer never shows an internal link's own text or title (it shows the live title of an item in the share, or "Unavailable item"), so every internal link in page `contentMd` and snippet `description` is rewritten, kept ones too:

| Link | In the payload |
|---|---|
| To a page, snippet or board in the bundle | `[link](/topics/shared/<page>)`, `[link](/snippets/<id>)`, `[link](/boards/<id>)`; title, query and hash dropped; no topic id |
| To anything else (note, private item, item of another topic, a topic itself) | `[Unavailable item](/<kind>/unavailable)`: no hidden id. A single-snippet link keeps nothing |
| Embed block (`[snippet](/snippets/<id> "embed")`) | Fixed word and mode kept, path as above |
| Reference usage (`[text][ref]`, `[ref][]`, `[ref]`; labels matched ignoring case and spacing) | Rewritten to the inline form above, so no typed label or bracketed text is left; internal definitions dropped. The plan said definitions would be kept and re-pointed to the placeholder; once every usage is rewritten nothing needs them, and a missed usage trips the fail-closed guard (its label still in the text, or `][` before a rewritten link) instead of rendering raw |
| Anything internal left after the rewrite (link text nested two levels, an image of an internal path, an unreadable definition) | The whole field becomes "This content can't be shown." (fail closed) |

Stored Markdown is unchanged (the Owner keeps their own link text). The share page renders the rewritten form with no client change: the placeholder paths resolve to "Unavailable item", `/topics/shared/<page>` to that page.

| Area | Built |
|---|---|
| TS | `sanitizeSharedMarkdown(md, keep)` in `utils/internalLinks.ts` (same link patterns as `resolveLinkTextForSearch`); `buildSharedView` applies it. |
| SQL | Migration `20261203120000_share_sanitize.sql`: `share_sanitize_md` (`stable`: it uses `jsonb_build_object`) + helpers `share_md_matches` (positions via `regexp_instr`), `share_md_item`, `share_md_link` (`immutable`); all `search_path = ''`, executable by nobody but the owner; `get_shared` re-created to pass the bundle's ids. Same patterns as the TS twin (JS `.` written as "not a line break"; the `w` flag for the multi-line definition pattern). |
| Test cases | `src/data/shareSanitize.fixture.ts`: every link form, to every kind of hidden and kept target; `supabase/tests/35_share_sanitize.test.sql` is generated from it, so SQL and TS are held to one expected text. |

**Known gap (accepted 2026-12-03):** link syntax inside code spans and code blocks is rewritten too, so a shared page shows `` `[Unavailable item](/notes/unavailable)` `` where the Owner wrote an internal link inside code. It only removes text, never adds any.

**Verified**

- Unit: `internalLinks.test.ts` (exact rewritten text; reference usages in all three forms with label case, spacing and line-break variants, to hidden and kept targets, leaving no label, `][` or definition; empty bundle, Markdown without internal links byte-identical, stable on its own output, six fail-closed cases, case-sensitive paths, the code-span gap); `sharedView.test.ts` (topic bundle and single snippet: exact text, no `PRIVATE-` and no hidden or topic id in `JSON.stringify`).
- pgTAP (local PostgreSQL 16 + pgTAP with a stub of the Supabase roles and `auth`, since Docker is not available here; CI runs the real stack): all 6 files pass, 134 assertions (`35_share_sanitize` 15, including the reference cases; `00_structure` unchanged, so the helpers are not executable by `anon` or `authenticated`). plpgsql_check (performance + extra warnings) reports nothing locally; CI's `supabase db lint` flagged `share_sanitize_md` as `immutable` over a `stable` expression, fixed by marking it `stable`. SQL output equals the TS output on every test case.
- Contract (CI `supabase` job, not run here): `api-check` asserts on the raw `rpc/get_shared` HTTP body (fixture page and snippet description link a private page, a note, a private topic and a kept page; exact text, no `PRIVATE-`, no hidden or topic id); `supabaseStore.test.ts` checks SQL/TS parity on the test cases through supabase-js as anon (topic bundle and single snippet). The edited `fixture.sql` was loaded into the local database and its anon `get_shared` checked.
- Leak check: the shared page now also holds reference links (full, collapsed, shortcut; hidden and kept). New payload step (`buildSharedView` / `buildSharedBoard` loaded with Vite's `runnerImport`) for the three share tokens and the two shared boards; then the existing DOM checks, unchanged and passing (21 share routes, 21 app routes).

**Mutation checks** (each applied alone, then reverted)

| Mutation | Caught by |
|---|---|
| SQL: `get_shared` returns raw `content_md` / `description` | pgTAP 35: 7 assertions |
| SQL: fail-closed guard off | pgTAP 35: 3 |
| SQL: kept links keep the Owner's text | pgTAP 35: 2 |
| SQL: hidden links keep their id | pgTAP 35: 4 |
| SQL: internal definitions kept | pgTAP 35: 6 |
| SQL: single-snippet description raw | pgTAP 35: 2 |
| TS: `sanitizeSharedMarkdown` returns its input | Vitest: 6; leak check (payload step) |
| TS: `buildSharedView` sends raw page Markdown | Vitest: 1; leak check |
| TS: `buildSharedView` sends raw snippet descriptions | Vitest: 2; leak check |
| TS: fail-closed guard off | Vitest: 2 |
| TS: kept links keep the Owner's text | Vitest: 2 |
| TS: hidden links keep their id | Vitest: 5 |
| TS: reference usages skipped and guard off | Leak check: payload step and the anonymous page DOM both show `PRIVATE-g` |

**Not verified here**: the Supabase stack itself (PostgREST, GoTrue, Postgres 17, `supabase db lint`): CI is the gate. Non-ASCII whitespace in link syntax may match differently in JS and Postgres (`\s`); any internal link either side misses still trips the fail-closed guard.

### PR 6c status (built)

Branch `phase6c-layout`, one commit per concern. Decisions (2026-12-03): full width on the page reader only; the article loses its card chrome; the share page is unchanged (reusing the switcher there is on the Polish list); hover opens the full panel; the load-time flash of the sidebar/theme prefs is accepted (Polish list).

| Area | Built |
|---|---|
| Prefs | `learning_hub_prefs` = `{ theme, sidebarCollapsed }`, merged on every write (`envelope.ts`); `DataStore.getSidebarCollapsed` / `saveSidebarCollapsed`, same pattern as the theme |
| Sidebar | Desktop collapse/expand button (`aria-expanded`) in the brand row; collapsed = a 64px icon rail (`--sidebar-rail-width`): search, sections, new topic, topic icons in their colour, avatar, sign out. Rail items carry their name in `aria-label` + `title`. Theme switcher only when expanded. Mobile drawer unchanged; the pref is ignored there |
| Page switcher | `features/topics/PageSwitcher.tsx`: the topic crumb is a disclosure button. Mouse hover (`pointerType === 'mouse'`, 200 ms) opens the panel and leaving closes it; click/tap pins it. Rows: number, title, completion, effective visibility; "Topic overview" link; Owner "+ New page" (private, title focused). Enter/Space opens and focuses the current page, Esc closes and refocuses the crumb, Tab out or an outside click closes. ≤640px the panel spans the breadcrumb |
| Completion | Icon button before the title field (`aria-pressed`, "Page complete") using `togglePageProgress`. `PageOutlineRail` (page-list + "Mark as complete" cards) deleted |
| Layout | `AppShell` drops the content cap on `/topics/:topicId/:pageId` only. The article has no border/background/shadow and is centred (max 80ch); notes panel stays on the right until 6d |

**Verified**

- Unit: `store.test.ts` device prefs (either write keeps the other; unreadable or invalid values fall back to defaults).
- Browser (production build, local mode, Chromium): rail persists across reload and navigation; switcher by mouse hover, click + outside click, keyboard only (Enter → current page focused, Tab, Esc → focus back on the crumb), tap on iPhone 13 with no horizontal scroll (390px), picking a page closes it, "+ New page" opens a new page with `?edit=1`; the check icon toggles by keyboard and survives reload, and the switcher row shows it. Screenshots in all three themes (reader, switcher, rail, phone, share page).
- Leak check passes (21 share routes, 21 app routes).

**Not verified here**: Supabase mode in a browser (no local stack); the new store methods only touch localStorage, as the theme ones do. No arrow-key navigation in the switcher (Tab only). A long topic list in the rail scrolls with the rail.

### PR 6d status (built)

Branch `phase6d-inline-notes`, one commit per concern. Decisions (2026-12-03): exact quote matching (editing inside a quote unanchors the note, undo re-anchors); "Attach to selection" for unanchored notes, also from the Mod-Alt-m / Add note popover; the drawer's open/closed state is a per-device pref; note text is plain text in the popover, with "Open in full editor".

| Area | Built |
|---|---|
| Schema | Migration `20261203150000_note_anchor.sql`: `notes.anchor jsonb` null, check `notes_anchor_shape` (an object with exactly `quote` 1–1000 chars, `prefix` and `suffix` ≤ 64). No "anchor needs `page_id`" rule: deleting a page nulls `page_id` and would hit it; the app ignores an anchor without a page. RLS, grants and `get_shared` unchanged |
| Data | `isNoteAnchor` (twin of the constraint) in `noteSnippetMutations.ts`; `createNote` / `updateNote` refuse a bad anchor, `updateNote({ anchor })` re-captures, `anchor: null` clears, a move to another page (or none) drops it. `SupabaseStore` maps the column. Local `migrateEnvelope` drops a malformed anchor, keeps the note |
| Matching | `features/editor/noteAnchors.ts`: `docText(doc)` = the editor's text without Markdown syntax (blocks and hard breaks as `\n`, embeds and images as nothing) with a document position per character; `captureAnchor` keeps the trimmed quote + 32 characters each side (never splitting a surrogate pair); `findAnchor` needs the exact quote, ties between duplicates go to the best prefix/suffix agreement, then the first |
| Editor | `features/editor/notesPlugin.ts` (used by `createEditor`; inert without `annotations`): re-matches every note on each document change and draws inline decorations (`data-note-id`; the Markdown never changes); reports matched ids in page order, the selection as an anchor, hover (mouse) and click/tap on a highlight (a DOM `click`: ProseMirror's `handleClick` skips taps), Mod-Alt-m (add for the selection, or open the note under the caret); registers a handle (`selectionAnchor`, `reveal`, `focus`). Only `PageInlineEditor` passes `annotations` |
| Popover | `features/topics/InlineNotes.tsx` `useInlineNotes`: "Add note" bubble below the selection (clear of the phone's own menu above), hover card after 200 ms, a popover to add / edit / delete (confirm) with Ctrl/Cmd+Enter, Esc, outside click, Tab kept inside, focus back to where it was opened (the editor, keeping its selection, or the drawer button; the editor after a delete). The add popover lists unanchored notes to attach instead |
| Drawer | `PageNotesPanel` = the drawer, toggled by "Notes n" in the top bar (`aria-expanded`, a warning dot when notes are unanchored). Sections: In the text (page order, Show in page), Unanchored notes (struck-through quote, Attach to selection), page notes; quick add without a selection unchanged. Pref `notesDrawerOpen` in `learning_hub_prefs`; ≤ 1120px it slides over the page, starts closed (pref ignored, like the sidebar on mobile), Esc closes and refocuses the toggle. A polite live region says when an edit unanchors notes or they match again. In raw Markdown mode the drawer lists anchored notes without "unanchored" |

**Verified**

- Unit: `noteAnchors.test.ts` (capture with context, trimming, page start/end, surrogate pairs; single, none, duplicates by prefix, by suffix, after text moved, tie → first, overlapping, Unicode, 1000-character cap, 200 notes on a 2000-sentence page under 200 ms; on real editor documents: text without syntax, ranges across marks and blocks and around an embed, raw Markdown → editor gives the same text and matches, every seed page maps every line back). `notesPlugin.test.ts` (highlight on the right duplicate, Markdown unchanged; edit inside a quote unanchors, undo re-anchors; edits around a quote keep it; new notes picked up; matched in page order; Mod-Alt-m adds or opens; click opens; handle reads the selection with the length limit and reveals; attach: an unanchored note re-anchors to the selection; unregisters in raw mode). `store.test.ts` (anchor create, keep, re-capture, clear, drop on page change, malformed refused, malformed stored anchor dropped; drawer pref merges with theme and sidebar).
- pgTAP (local PostgreSQL 16 + pgTAP with a stub of the Supabase roles and `auth`; CI runs the real stack): 7 files, 151 assertions pass. New `50_note_anchor` (16: valid and edge shapes, 8 malformed shapes refused on insert and update, stranger reads and changes nothing, anon refused); `30_get_shared` (+1) anchors its private note on the shared page and asserts no `anchor`/`quote` in the bundle.
- Contract and API check (CI `supabase` job, not run here): `supabaseStore.test.ts` round-trips the anchor and drops it when the note changes topic; the API fixture's private note is anchored on the shared page (the raw `get_shared` body is already checked for `PRIVATE-`), and the Owner reads the anchor back.
- Leak check: a `PRIVATE-inline-note` anchored on a shared page; share payloads carry no `anchor`/`quote`/`notes` key; anonymous share pages show no `data-note-id`, drawer or "Add note"; the Owner's page shows the highlight on exactly the quoted text (positive control). Passes (21 share routes, 22 app routes).
- Browser (production build, local mode, Chromium): add by selection + bubble and by Ctrl+Alt+M (focus moves to the note, returns to the editor); hover card; click to edit; delete from the drawer; type inside a quote → "Unanchored notes" and the live message, Ctrl+Z → highlighted again; Attach to selection from the drawer and from the Add note popover; Show in page selects the quote; the drawer state survives reload; the stored page Markdown is byte-identical after all of it. iPhone 13 (emulated): the drawer starts closed, the bubble sits below the selection (36px tall), a tap on a highlight opens the popover, the drawer covers the full height, Esc closes it and refocuses the toggle, no horizontal scroll. No console errors. Screenshots in all three themes and at phone width are in the PR.

**Mutation checks** (each applied alone, then reverted)

| Mutation | Caught by |
|---|---|
| SQL: `notes_anchor_shape` dropped | pgTAP 50: 9 |
| TS: `findAnchor` ignores prefix/suffix | Vitest `noteAnchors`: 4 |
| TS: highlights mapped through edits instead of re-matched | Vitest `notesPlugin`: 1 (edit inside a quote unanchors; undo re-anchors) |
| TS: `buildSharedView` sends page notes' anchors | Leak check: payload step |
| TS: the Owner's page passes no annotations | Leak check: owner positive control |

**Not verified here**: Supabase mode in a browser (no local stack; the new code only calls existing `createNote` / `updateNote` / `deleteNote` with the mapped column). Real long-press selection handles on a phone (emulation sets the selection by script; check on a device). Screen-reader pass. The bubble and hover card hide on scroll instead of following the text (`shortcut:` comment). Highlights are not shown in raw Markdown mode. A tap on text that is still selected (right after adding a note) goes to the phone's selection menu, not the note.

### PR 7 status (built)

Branch `phase7-images`, one commit per concern. Decisions: [D10](#owner-decisions).

| Area | Built |
|---|---|
| Line breaks (first code commit) | Shift+Enter inside a line was already written as backslash-newline. The literal `<br />` on share pages came from stored HTML breaks (older content and Milkdown's empty-line placeholder), which react-markdown shows as text because raw HTML is off. `utils/markdownBreaks.ts` `brToBreak` turns `<br>` / `<br />` HTML nodes into mdast breaks: the renderer converts all of them (a lone one becomes an empty paragraph, i.e. a blank line); the editor converts inline ones on load, so they are written back as backslash-newline, and leaves its own empty-line placeholder and table cells alone (a GFM row can't hold a backslash break); `keepsStructure` applies the same transform so such content doesn't drop to raw Markdown |
| Schema | Migration `20261204120000_media_bucket.sql`: bucket `media` (private, 2097152 bytes, WebP/JPEG). Policies on `storage.objects`: `media_owner_insert` (Owner, name `<uuid>.(webp\|jpg)` at the root), `media_owner_select` / `media_owner_delete` (Owner's own files), `media_shared_select` (`anon`, `authenticated`: `private.media_is_shared(name)`); no update policy (no overwrite). `private.media_is_shared` (security definer, `search_path = ''`) is in a schema the Data API doesn't expose; `anon`/`authenticated` may execute it only because the policy runs as them. `public.list_media()` (invoker, so RLS applies; Owner's files with size) for Settings; `anon` has no execute (Supabase grants new public functions to `anon` by default, so it is revoked explicitly). CI's `supabase` job now starts `storage-api` |
| Files | `<uuid>.webp\|jpg` at the bucket root, no owner id (paths appear in shared Markdown). Markdown: `![alt](media:<name>)` |
| Compression | `utils/imageCompress.ts`: PNG/JPEG/WebP/GIF in (≤ 40 MB), `createImageBitmap` with EXIF orientation, ≤ 1600px, WebP 0.82 → 0.7 → 0.6, then 75 % and 50 % size, until ≤ 2 MB; JPEG on white where the browser returns PNG for WebP (Safari). Always re-encoded (drops EXIF/GPS) |
| Store | `uploadMedia` (Supabase: 1 GB quota checked from `list_media` first; `upsert: false`), `getMediaUrls` / `getSharedMediaUrls` (`createSignedUrls`, 1 h, cached until 5 minutes before expiry; names Storage refuses are left out), `listMedia`, `deleteMedia` (Storage API, never SQL: Storage refuses direct deletes and would keep the file). Local demo: data URLs in `learning_hub_media`; shared lookups follow `isMediaShared` |
| Editor | `/image` → Upload (file or drop, alt) or By URL (`NoteInsertImageModal`). Pasted/dropped image files → compress → upload → `![<file name>](media:…)` after the current block (`shortcut:` the position is taken when the file arrives). Image node view: `media:` sources load through `getMediaUrls` (one batched request per tick, `batchMediaUrls`), never the raw `media:` src; refused ones show "(unavailable)" in the alt |
| Renderer | `MarkdownRenderer` `mediaSource`: a `urlTransform` lets only well-formed `media:` sources through react-markdown's filter; `MediaImage` shows the signed URL, or "Image unavailable: <alt>" (no source, or refused). Share pages pass `getSharedMediaUrls`. The unreachable non-owner branches (note, snippet, page readers) pass none and show the placeholder |
| Settings | `MediaStorageCard`: themed `<meter>` against 1 GB (local: ≈ 2 MB of images), count, unused images (no page, note or snippet description refers to them, older than 24 h) with a confirmed "Delete unused" |

**Verified**

- Unit (Vitest): `roundTrip` (Shift+Enter → backslash-newline; stored `<br>` variants load as hard breaks and are written as backslash-newline; empty-line placeholder, a `<br>` in a table cell and other HTML kept; `media:` byte-exact; node view uses the resolved URL and never the `media:` src; paste/drop hand image files to the host and insert nothing); `MarkdownRenderer` (`<br>` forms render as breaks, never tag text; raw HTML stays off; `media:` via the source, refused → placeholder, no source → placeholder with no request; malformed `media:` and `javascript:` blocked); `media` (reference parsing, `isMediaShared` cases, unused files with the 24 h grace, batching); `imageCompress` (fit, step order, give-up, refused types); `store` (local media: store/list/serve/delete, signed-out refused, shared lookups follow sharing, the 3 MB cap).
- pgTAP (local PostgreSQL 16 + pgTAP with a stub of the Supabase roles, `auth`, `storage`, the default `anon` function grant and Storage's delete guard; CI runs the real stack): 8 files, 187 assertions. New `60_media` (25): bucket settings, exactly four policies, anon and stranger see only files referenced by a link page in a link topic or a link snippet (not a private page, a private topic, a note, a private snippet or an unreferenced file), no anon/stranger upload, `list_media` empty for the stranger and refused to anon, Owner upload rules (uuid names, no folders, media bucket only), no overwrite, unsharing/removing ends access and sharing a topic opens its link pages, `media_is_shared` refuses malformed names. `00_structure` (+1): `private` holds only `media_is_shared`, security definer with `search_path` pinned; `list_media` is the only new function `authenticated` may run.
- Contract (CI): upload, list with size, Owner signed URL downloads, no public URL, PNG/over-2 MB/overwrite/folder refused, anon signs only while a link page references the file (not after it goes private, not from a note), stranger can't upload, sign, list or delete, Owner delete removes the file, no owner id in the `get_shared` body.
- API check (CI, raw HTTP to Storage): the same rules through `/storage/v1` (upload, sign, public, authenticated download, list, delete) for anon, stranger and Owner.
- Leak check: a shared image renders on the anonymous share page; an image used only by a private page and a note never appears in a payload or an anonymous page (name or bytes); the Owner's editor shows it (positive control); a stored-`<br>` page shows breaks and no tag text. Passes (21 share routes, 22 app routes).
- Browser (production build, local mode, Chromium): `/image` upload of a 3000×2000 PNG (18 MB) → 1600×1067 WebP, 1.0 MB, about 0.8 s; paste of a PNG; both shown after reload; Settings usage, unused detection (an over-a-day-old unused file listed, a fresh one not) and Delete unused; Cyber Lab and Cyber Blueprint. Requests only to the app origin and Google Fonts; no console errors.

**Mutation checks** (each applied alone, then reverted)

| Mutation | Caught by |
|---|---|
| SQL: shared policy ignores the topic's visibility | pgTAP 60: 3 |
| SQL: notes count as shared | pgTAP 60: 4 |
| SQL: insert policy without the name pattern | pgTAP 60: 4 |
| SQL: an update policy added | pgTAP 60: 2 |
| SQL: bucket public | pgTAP 60: 1 |
| SQL: `list_media` left executable by anon (Supabase's default grant) | pgTAP 00: 1, 60: 1 (and CI caught it on the first push) |
| TS: renderer without `brToBreak` | Vitest `MarkdownRenderer`: 4; leak check: 2 |
| TS: editor without the `<br>` plugin | Vitest `roundTrip`: 4 |
| TS: `isMediaShared` ignores the topic's visibility | Vitest `media`: 1 |
| TS: `findUnusedMedia` without the 24 h grace | Vitest `media`: 1 |
| TS: share page passes no media source | Leak check: 1 |
| TS: renderer without the `media:` URL filter | Vitest `MarkdownRenderer`: 2 |
| TS: local `getSharedMediaUrls` ignores sharing | Vitest `store`: 1 |

**Not verified here**: Supabase mode in a browser (no local stack in this container; the data path is covered by the contract test and API check in CI). Safari's JPEG fallback (needs a real Safari). Real phone paste/drop. The 1 GB quota is a client-side check only (`shortcut:` comment); a policy can't see a file's size. A CSP (PR 9) must allow `img-src` for the Supabase host and `data:` (local demo). Signed URLs already handed out keep working until they expire (up to 1 hour) after a page is unshared. `media_is_shared` reads the raw stored Markdown, so an image on a shared page whose text fails `get_shared`'s sanitizer closed is still signable (its name only appears in that page).

### PR 8 status (built)

Branch `phase8-search-settings`, one commit per concern. Decisions: [D11](#owner-decisions).

| Area | Built |
|---|---|
| Schema | Migration `20261205120000_search.sql`. GIN **expression** indexes (no stored column, so `select *` downloads nothing more) on `private.search_doc(title, body)` for topics (name, description), pages (title, content), notes (title, tags + content), snippets (title, language + tags + description + code) and boards (title, `private.board_text(scene)`: the text elements). `search_doc` = `simple` dictionary (no stemming or stop words, code words stay whole), title weight A over body B, after `private.search_words` (link destinations dropped, ASCII punctuation → space, non-ASCII kept). Helpers in `private`, executable by `authenticated` only |
| `search_workspace(q)` | plpgsql, security invoker (RLS applies), empty unless `is_owner()`. At most 8 words / 200 characters; every word as a prefix (`'w':*` joined with `&`), ranked by `ts_rank`, then `updated_at`; at most 50 rows; excerpt by `ts_headline` with the match between chr(2) and chr(3). Fewer than 5 hits (and a query of 2+ characters): rows holding the whole query as a substring (`ILIKE`, `\`, `%` and `_` escaped, per column) follow as `partial`, excerpt by `private.search_excerpt`. Pages report their effective visibility. Revoked from `public`, `anon`, `authenticated`, granted to `authenticated` |
| `database_size()` | Security definer, `search_path = ''`; bytes for the Owner, null for anyone else; same explicit revoke/grant |
| Data layer | `search` (Supabase: one RPC; local: `runOwnerSearch` in `data/search.ts`, the TS twin, own rows only), `getDatabaseSize` (local: null), `exportData` (envelope with board scenes), `downloadMedia`, `importMedia` (original name, `upsert: false`, existing → skipped), `importBackup` in both modes (local: validate, skip existing ids, take the Owner's id, new tokens for link items). Parity fixture `searchParity.fixture.ts` runs against both stores. Link text is matched as written (search is Owner-only, so the L2 resolver went) |
| Screens | `Ctrl/Cmd+K`: debounced (200 ms, 2+ characters), grouped, excerpts with `<mark>`, "partial match" label, last option "All results for …". `/search?q=&type=` (inside the signed-in shell): type filters with counts (`aria-pressed`), a "Partial matches" section |
| Export | `data/exportData.ts` + `utils/zip.ts` (stored zip, CRC-32, UTF-8 names, no library). JSON backup without share tokens (plus `exportedAt`); Markdown zip (`topics/NN-topic/NN-page.md` + README, `notes/`, `snippets/` with a fence longer than any backtick run, `boards/*.excalidraw`, `media:` → relative `images/` paths); images zip(s) of at most 250 MB each. A dialog shows size and the 5 GB/month egress before images download |
| Import | JSON backup in both modes; **Import images**: several files, each checked (name pattern, 2 MB, WebP/JPEG magic bytes), uploaded under its original name, existing names skipped, the batch checked against the 1 GB quota first, progress and a failure list |
| Settings | Order: Appearance, Account (name, email, Sign out), Storage (images against 1 GB, database against 500 MB from `database_size`), Export, Import, Demo data (local only) |

**Verified**

- Unit (Vitest, 230 pass): search twin (parity cases, Owner-only, excerpt marks the matching word, ranking, cap, blank queries), `SearchExcerpt`, zip (`unzip -t` on the output), export (tokens stripped, relative paths, fences, parts), store (download, export, local import round trip with a foreign `ownerId`, invalid backups, image import and checks).
- pgTAP (local PostgreSQL 16 stub, CI runs the real stack): 9 files, 208 assertions. New `70_search` (30): anon refused (search, size, helpers), stranger empty and null size, prefix, partial (`type` → `sourcetype`), excerpt markers, all words, board text, snippet code, note tags, effective visibility, title ranks first, destinations not indexed, `%` and `_` literal, operators harmless, blank, 50 cap, partial only below 5. `00_structure` (+1): the new functions' grants, and anon may run only `media_is_shared` in `private`. `plpgsql_check` clean.
- Contract (CI): search parity on Supabase, size for the Owner only, export with scenes, stranger and anon refused, `downloadMedia`, `importMedia` (new, existing, bad bytes, stranger).
- API check (CI, raw HTTP): `search_workspace` and `database_size` refuse anon (42501); the stranger gets `[]` and null; the Owner finds the fixture topic.
- Leak check: on every share route Ctrl+K and Meta+K open nothing (no dialog, search input or search text); `/search` signed out goes to sign-in; Owner positive control finds private items. Passes (21 share routes, 25 app routes).
- Browser (production build, local mode): Ctrl+K, excerpts, All results, filters, Partial matches, exports (`unzip -t` OK, no `shareToken`), JSON and image import, Sign out, no horizontal overflow on a phone.

**Mutation checks** (each applied alone, then reverted)

| Mutation | Caught by |
|---|---|
| SQL: `search_workspace` left executable by anon | pgTAP 00: 1 |
| SQL: `database_size` not Owner-gated | pgTAP 70: 1 |
| SQL: `%` / `_` not escaped in partial matches | pgTAP 70: 1 each (`k%t`, `k_a`) |
| SQL: link destinations indexed | pgTAP 70: 1 |
| SQL: partial matches never run | pgTAP 70: 5 |
| SQL: board text dropped | pgTAP 70: 1 |
| SQL: no prefix match (exact words) | pgTAP 70: 1 (`sourcet` checks `partial = f`; the first version survived through the partial fallback and was tightened) |
| SQL: search helpers executable by anon | pgTAP 00 + 70 |
| SQL: partial rows not excluding full-text hits | pgTAP 70 |
| SQL: title weighted like the body | pgTAP 70: ranking |
| TS twin: no own-rows filter | Vitest: 4 |
| TS twin: link destinations searched / partial never runs / exact words / board text dropped / no exclusion / no 50 cap / no title-first ranking | Vitest parity and unit tests (each caught) |
| Export: share tokens kept in the JSON | Vitest: 2 |
| Export: image paths one level too deep | Vitest: 2 |
| Export: fixed ```` ``` ```` fence around code that holds backticks | Vitest: 1 |
| Zip: CRC-32 without the final XOR / wrong central-directory offset | Vitest: 2 each (incl. `unzip -t`) |
| Export: images never split into parts | Vitest: 1 |
| Export: local image download returns empty bytes | Vitest `store`: 1 |
| Export: title always prepended to pages | Vitest: 1 |
| Import: existing ids not skipped | Vitest: 1 |
| Import: link items get no new token | Vitest: 1 |
| Import: rows keep a foreign `ownerId` | Vitest: 1 (the first fixture already carried the Owner's id and was tightened) |
| Import images: bytes not checked / no 2 MB check / existing name overwritten | Vitest: 1 each |
| Import: backup not validated before a local import | Vitest: 1 |
| UI: a search input on share pages | Leak check: 42 (every share route, Ctrl+K and Meta+K) |
| UI: `/search` outside the signed-in shell | Leak check: 1 |

**Not verified here**: Supabase mode in a browser (the database meter and the exact "already exists" message from Storage are covered by the contract test in CI only). Excerpts can start mid-word. Tokenisation of non-ASCII text follows the `simple` parser (e.g. CJK without spaces is one word). Markdown export links between items still point at app paths. Images inside board scenes are not exported (boards hold none: the image tool is off).

### PR 9a status (built)

Branch `phase9a-headers`. Decisions: D12.

| Area | Change |
|---|---|
| `vercel.json` | On `/(.*)`: `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` (share tokens in the URL never reach Google Fonts or image hosts), `Permissions-Policy` (camera, microphone, geolocation, payment, USB off). `X-Robots-Tag: noindex` on `/s/(.*)` unchanged |
| CSP | `default-src 'self'`; `script-src 'self'`; `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com` (Excalidraw, Milkdown and CodeMirror inject styles); `font-src 'self' data: https://fonts.gstatic.com`; `img-src 'self' data: https: https://pbafojwddacdyovrllxy.supabase.co`; `connect-src 'self' https://pbafojwddacdyovrllxy.supabase.co`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'` |
| `vite.config.ts` | `preview.headers` = the `/(.*)` headers of `vercel.json`, so `vite preview` and the leak check run under the production CSP |
| `scripts/leak-check.mjs` | Fails if the preview sends no CSP, on any CSP console violation except esm.sh font fallbacks and `Skipped glyph subsetting`, and on any esm.sh request that was not blocked by the CSP (`requestfailed` with `csp`) or that finished. A text element on the board embedded in a shared page, so its preview embeds `data:` fonts |

**Allowances tested in the browser** (production build, local mode, Chromium; screens: Home, notes, snippets with CodeMirror, boards, settings, a topic, a page with a text board embed and the Milkdown editor, Ctrl+K search, a board with a drawn rectangle and Export PNG; plus the leak check's 46 routes):
- `'wasm-unsafe-eval'` and `worker-src blob:`: **not needed**, left out. With them the console was identical: the subsetting worker still fails and subsetting still stops at its `eval`.
- `font-src data:`: **needed**. Without it the board preview's inline SVG cannot load its embedded fonts, so board text renders in a serif fallback instead of Excalidraw's fonts (screenshots compared; the leak check fails without it).
- `'unsafe-eval'`: **not added**. It is only needed for glyph subsetting; without it previews embed whole fonts (an SVG of about 34 kB instead of 3 kB for one line of text, in memory only) and log `Skipped glyph subsetting`.
- esm.sh: about 230 font fallbacks per board load fail with `csp` in the browser (accepted noise). Requests went only to the app origin, `fonts.googleapis.com` and `fonts.gstatic.com`.
- Supabase build (`VITE_DATA_BACKEND=supabase`, dummy anon key): a share page calls `pbafojwddacdyovrllxy.supabase.co/rest/v1/rpc/get_shared` with no CSP violation (the request then stopped at this sandbox's network proxy).
- Mutation check: removing `data:` from `font-src` fails the leak check (2 violations); removing the CSP fails it ("sends no CSP").

**Not verified here**: the headers on a real Vercel deploy (check with `curl -I` against the preview); Supabase mode end to end (sign-in, signed Storage image URLs: same host, allowed by `img-src`); Safari and Firefox CSP reporting.

### S1. Raw Markdown in the share bundle (fixed in PR 6b)

**Fixed in PR 6b** with option 1 (decided 2026-12-03), extended to kept links: see [PR 6b status](#pr-6b-status-built). The text below is the original finding.

**Found 2026-12-02, pre-existing (PR 5c), to fix in PR 6b, before any share link is sent.** `get_shared` (and its local twin `buildSharedView`) returns each shared page's `contentMd` and each snippet's `description` **raw**. Link text is free text the Owner typed, so `[Private plan](/topics/<t>/<private page>)` or `[PRIVATE-in-desc](/notes/<id>)` sends that text to anonymous viewers in the JSON response. The renderer replaces it with "Unavailable item", so the DOM is clean and the leak check (which reads only the DOM) passes, but the title is in the network response. PR 6 adds nothing to this: embed tags carry a fixed word (`snippet` / `whiteboard`), never a title.

The follow-up PR should propose and build one of:

1. **Neutralise in `get_shared`** (preferred): before returning, rewrite every internal link whose target is not in the bundle so its text is `Unavailable item` (and drop reference definitions pointing at such targets), in SQL alongside the existing filters, mirrored in `buildSharedView`. Needs a Markdown-aware rewrite in plpgsql (inline links with nested brackets, reference links, titles); `resolveLinkTextForSearch` already shows the rules to match.
2. **Neutralise on save**: the app rewrites internal link text to a fixed word before saving (as embeds do) and renders live titles. Simpler SQL, but it changes stored content and needs a migration of existing rows.

Coverage either way: pgTAP on `get_shared` (a link page and a link snippet description linking a private page, a note, a private snippet/board and an item of another topic must return no `PRIVATE-` text anywhere in the JSON), the same in `sharedView.test.ts`, and a leak-check step that records the `get_shared` / bundle response body (local mode: the `buildSharedView` result) and fails on `PRIVATE-`, not only the DOM.

## Config checklist

Every external setting the code depends on. **No secret values here.** "Done" = confirmed by the Owner on 2026-11-30.

### Supabase (dashboard)

| Setting | Where | Expected value / format | PR | Status |
|---|---|---|---|---|
| Project | Dashboard | Free plan, region Singapore | 5a | Done |
| GitHub integration | Project Settings → Integrations → GitHub | This repo; working directory `.` (the repo root, which contains `supabase/`); deploy to production on push to `main`; branching off | 5a | Done |
| Supabase 'Deploy to production' enabled (production branch main, working directory '.') | Project Settings → Integrations → GitHub | Enabled | 5a | Done |
| Auto-enable RLS on new tables | Database settings | On | 5a | Done |
| Automatic API grants / expose new tables | Data API settings | Off (migrations grant explicitly) | 5a | Done |
| Exposed schemas | Project Settings → Data API | Includes `public` | 5a | Check |
| Migrations applied | Database → Migrations | The three 5a migrations listed after merge | 5a | After merge |
| v2 migrations | Database → Migrations | Every file in [V2.md, Before go live](V2.md#before-go-live) listed | v2 | Before go live |
| Site URL | Authentication → URL Configuration | Production `https://<project>.vercel.app` | 5b | Done |
| Redirect URLs | Authentication → URL Configuration | `http://localhost:3000/**` and the Vercel preview pattern `https://<project>-*-<team>.vercel.app/**` | 5b | Done |
| Email provider | Authentication → Sign In / Providers → Email | Enabled (magic link) | 5b | Check |
| Email sender | Authentication → Emails → SMTP | Built-in (no custom SMTP). Owner's address must be a project team member | 5b | Check |
| Allow new users to sign up | Authentication → Sign In / Providers | **Off**, before anything else (step 1 of the Owner bootstrap; sign-ups are never open) | 5b | Later |
| Owner user | Authentication → Users → Add user → Create new user | The Owner's email, auto-confirm on (step 2) | 5b | Later |
| `app_owner` row | SQL Editor | `insert into public.app_owner(owner_id) select id from auth.users where email = '<owner email>';` — step 3, must report 1 row; the email is typed there, never committed | 5b | Later |
| First Owner sign-in | The app on Production, after the flag redeploy (step 5) | Magic link to the Owner's email, opened in the same browser | 5b | Later |
| Project URL + anon (or publishable) key | Project Settings → API Keys | `https://<ref>.supabase.co`; public key | 5b, 7 | Done (in Vercel) |
| Session pooler connection string | Connect → Session pooler | `postgresql://postgres.<ref>:<password>@<pooler-host>:5432/postgres` (IPv4) | 7 | Later |
| Storage bucket `media` | Storage → Buckets | Created by the PR 7 migration on merge: private, 2 MB, `image/webp` + `image/jpeg`; four policies on `storage.objects` (`media_owner_insert/select/delete`, `media_shared_select`). Nothing to set by hand; check it is listed as private after merge | 7 | After merge |
| Usage | Organization → Usage | Watch DB (500 MB), Storage (1 GB), egress (5 GB) | ongoing | — |
| **Never** | — | Don't use the `service_role` key anywhere; don't run `supabase config push` against production (`config.toml` is local-only) | all | — |

### Vercel (Project → Settings → Environment Variables)

| Setting | Expected value | Environments | PR | Status |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` | Production + Preview | 5b | Done |
| `VITE_SUPABASE_ANON_KEY` | anon / publishable key (public) | Production + Preview | 5b | Done |
| `VITE_DATA_BACKEND` | `supabase` (unset = `local`) | **Production only**, then redeploy Production (step 4 of the Owner bootstrap) | 5b | Later |
| Git / builds | Production branch `main`, preview per branch, build from `vercel.json` | — | — | Done |

### GitHub (repo Settings)

| Setting | Where | Expected value | PR | Status |
|---|---|---|---|---|
| CI required checks (optional) | Branches → branch protection for `main` | Require `check` and `supabase` to pass | 5a | Optional |
| `SUPABASE_URL` | Secrets and variables → Actions → New repository secret | Project URL `https://<ref>.supabase.co`, from Supabase Project Settings → Data API (same value as Vercel `VITE_SUPABASE_URL`). Used by `keepalive.yml` | 7 | Later |
| `SUPABASE_ANON_KEY` | same | anon (legacy) or publishable key, from Supabase Project Settings → API Keys (same value as Vercel `VITE_SUPABASE_ANON_KEY`). Used by `keepalive.yml` | 7 | Later |
| `SUPABASE_DB_URL` | same | Session pooler string from Supabase **Connect** (top bar) → Session pooler, with `[YOUR-PASSWORD]` replaced by the database password (URL-encode special characters; reset it under Database → Settings if lost). Used by `backup.yml` only | 7 | Later |
| `BACKUP_PASSPHRASE` | same | Long random string you generate (e.g. `openssl rand -base64 32`), also kept in a password manager: without it the backups can't be decrypted (the repo is public, so backups are encrypted). Used by `backup.yml` | 7 | Later |
| Keep-alive workflow | Actions → Keep-alive → Run workflow | `.github/workflows/keepalive.yml`: daily 04:23 UTC + manual; POSTs `rpc/get_shared` with a dummy token (returns `null`). Run once by hand after adding the secrets; it must go green | 7 | Later |
| Backup workflow | Actions → Backup → Run workflow | `.github/workflows/backup.yml`: Sundays 02:41 UTC + manual, never on PRs; artifact `db-backup` (`learning-hub-<date>.tar.gz.gpg` with `roles.sql`, `schema.sql`, `data.sql`), kept 30 days. Run once by hand, download it and test-decrypt: `gpg -d learning-hub-<date>.tar.gz.gpg \| tar -tzf -` | 7 | Later |
| Scheduled workflows | Actions tab | Re-enable if GitHub turns them off after 60 days with no repo activity | 7 | — |
