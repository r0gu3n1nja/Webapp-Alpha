# Learning Hub

A personal, client-side study workspace for organizing technical learning into **Topics → Pages**, taking **Notes**, storing **Code/Config Snippets**, and sketching **Whiteboards**. Only the Owner signs in; anyone with a share link gets a read-only view (link-only sharing, no friend accounts).

## Setup

```bash
npm install
npm run dev      # starts local Vite dev server on port 3000
npm run lint     # runs strict TypeScript type-checking (tsc --noEmit)
npm test         # runs the Vitest suite once
npm run build    # builds production bundle to dist/
npm run leak-check  # after build: Playwright check of share/sign-in/Owner views and network (local mode)
```

**Data backend** (`VITE_DATA_BACKEND`, read at build time):

| Value | Store | Used by |
|---|---|---|
| unset or `local` | `LocalStorageStore`: demo data in this browser, "Continue as demo Owner" sign-in | dev, tests, CI, Vercel previews |
| `supabase` | `SupabaseStore`: the Supabase project, Owner magic-link sign-in. Also needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` | Vercel Production only |

Any other value, or `supabase` without the two keys, shows an error screen instead of falling back to local storage. `@supabase/supabase-js` is loaded with `import()` only in Supabase mode; the local build contains none of it.

Database (Supabase): migrations live in `supabase/migrations/` and are applied to the hosted project by the Supabase GitHub integration when a PR merges to `main`. To run the database tests locally (needs Docker and the Supabase CLI):

```bash
supabase start            # local stack, applies all migrations
supabase db reset         # empty database (the pgTAP tests use fixed ids)
supabase test db          # pgTAP: RLS, grants, share tokens, get_shared
```

`supabase/api-check/` holds an HTTP check against the local stack, and `src/data/supabaseStore.test.ts` runs `SupabaseStore` against it (skipped unless `SUPABASE_URL` points at a local stack; see the CI `supabase` job for the exact commands). `supabase/config.toml` is for the local stack only; never push it to the hosted project.

Hosting: Vercel Hobby, connected to GitHub, with a preview deploy per branch. `vercel.json` (SPA rewrite to `/index.html`) is the only host-specific file and also sets the security headers on every path: a Content Security Policy, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and a `Permissions-Policy` that turns off camera, microphone, geolocation, payment and USB. The CSP allows only the app origin, Google Fonts, the Supabase project `pbafojwddacdyovrllxy.supabase.co` (API and Storage), `data:` images and fonts, and `https:` images (images by URL). If the Supabase project changes, update `connect-src` and `img-src` in `vercel.json`. `vite preview` sends the same headers (`vite.config.ts`), so `npm run leak-check` runs every route under the CSP and fails on any violation it does not expect.

`npm run dev` and `npm run build` first copy Excalidraw's fonts into `public/excalidraw-assets/` (git-ignored, `scripts/copy-excalidraw-assets.mjs`); `npm run build` then fails if any font is missing from `dist/excalidraw-assets/` (`scripts/check-excalidraw-assets.mjs`).

## Current Status — PR 6 (Notion-like editor)

- **Edit in place**: for the Owner, a page, a note and a snippet description are edited where they are read (Milkdown block editor, lazy-loaded). The split view, the notes Write / Split / Preview switcher and the notes toolbar are gone. Content is still stored as Markdown; opening a page never rewrites it, and content the editor can't keep exactly (for example reference-style links) opens as raw Markdown.
- **"/" menu**: headings, lists, checklist, code block (language picker, "Save as snippet" in notes), table, Tip / Warning / Splunk analogy callouts, divider, image by URL, **/page** (new private page in the same topic, linked), **/snippet** and **/whiteboard** (embedded, or a link; "Show as link" / "Show as embed" per block). Each picker starts with **New snippet** / **New board**: a new snippet (title, language, code) or board is created **private** in the page's topic and embedded; a new board opens full-screen over the page for drawing. Picker rows show a board thumbnail or the snippet language and when it was last updated. Boards embed as a small read-only picture; Excalidraw loads only when one is on screen.
- **Markdown shortcuts** (`## `, `- `, `1. `, `- [ ] `, `> `, ```` ``` ````, `---`, `**bold**`), **Markdown toggle** for raw editing, **Import .md** on a page (replace or append), and a drag handle for blocks (desktop).
- **Embeds in Markdown**: a paragraph holding only `[snippet](/snippets/<id> "embed")` or `[whiteboard](/boards/<id> "link")`. Share pages show an embed only for a `link` item of the shared topic; anything else reads "Unavailable item".

## PR 8 (search and settings)

- **Search** (Owner only): `Ctrl/Cmd+K` or `/search?q=`. Searches topics, pages, notes (with tags), snippets (with code) and board text; every word matches as a word start (`sourcet` finds `sourcetype`). When fewer than 5 items match, items containing the text anywhere (`type` inside `sourcetype`) follow as "partial matches". Excerpts highlight the match. On Supabase this is Postgres full-text search in one call (`search_workspace`); share pages never offer search.
- **Settings → Export**: a JSON backup (share tokens left out), a Markdown zip (one folder per topic, notes, snippets, boards as `.excalidraw`; images referenced as `images/<name>`) and an images zip (split at 250 MB; it counts against the 5 GB monthly egress).
- **Settings → Import**: a JSON backup in both modes (existing items are skipped, so it can be re-run) and **Import images** (files from an images export, uploaded under their original names; existing ones are skipped).
- **Settings → Account** (Sign out) and **Storage** (images against 1 GB, database against 500 MB).

## PR 7 (images in Supabase Storage)

- **Upload, paste or drop images** in any editor (pages, notes, snippet descriptions): `/image` → Upload (file or drop, alt text) or By URL; pasting or dropping an image file into the text uploads it too. Every image is re-encoded in the browser (no library): WebP (JPEG on white where the browser can't encode WebP, e.g. Safari), at most 1600px on the longer side and 2 MB; this also strips EXIF data such as GPS position. SVG is refused; GIFs keep their first frame.
- **Stored privately**: Supabase Storage bucket `media` (private, 2 MB, WebP/JPEG only), files named `<uuid>.webp|jpg` with no owner id in the path. The Markdown holds `![alt](media:<uuid>.webp)`. Only the Owner uploads and deletes; nobody overwrites.
- **Shown through signed URLs** that expire after 1 hour. On share pages an image shows only while something currently shared references it (a `link` page in a `link` topic, or a `link` snippet's description); notes never count. Storage policies enforce this (`private.media_is_shared`); `get_shared` is unchanged. Rotating a share link does not revoke images whose names an old viewer kept while the page stays shared (accepted: names are random UUIDs); making the page private or removing the image does.
- **Settings → Image storage**: usage against the 1 GB free tier, and **Delete unused** for images no page, note or snippet uses that are over a day old (after a confirmation).
- **Local demo**: images live in this browser (`learning_hub_media`, data URLs, about 3 MB of storage).
- **Line breaks**: Shift+Enter is saved as backslash-newline; stored `<br>` / `<br />` now render as line breaks (raw HTML stays off) and the editor writes them back as backslash-newline.

## PR 6d (inline notes)

- **Notes on selected text**: on the Owner's page, select text and press **Add note** (the button appears below the selection) or **Ctrl/Cmd+Alt+M**. The text gets a subtle highlight; hovering it (mouse) shows the note, and a click or tap opens it to edit (plain text, "Open in full editor") or delete.
- **The page Markdown never changes**: a note stores an anchor (`notes.anchor`: the quoted text plus up to 32 characters each side). Highlights are drawn by the editor only. If an edit changes the quoted text, the note becomes **unanchored** (undo brings it back); select new text and use **Attach to selection** in the drawer, or pick the note in the Add note popover.
- **Notes drawer**: "Notes" in the page's top bar opens a drawer with the page's notes (in the text, in page order with "Show in page"; unanchored; page notes without a quote) and the quick add without a selection. Open/closed is remembered per device; at 1120px and below it slides over the page and starts closed.
- **Never shared**: share pages, `get_shared` and its local twin carry no notes, anchors or highlights (pgTAP, API check, leak check). In raw Markdown mode there are no highlights; the drawer still lists every note.

## PR 6b (share payload)

- **Share payloads carry only what the share page shows.** `get_shared` (and its local twin `buildSharedView`) rewrites every internal link in page Markdown and snippet descriptions: items in the share become `[link](…)` (the page shows their live title), anything else `[Unavailable item](/<kind>/unavailable)` with no hidden id; embeds keep their fixed word and mode; internal reference definitions are dropped. If a link can't be rewritten safely, the whole field reads "This content can't be shown." Stored Markdown is never changed.
- **Leak check** also inspects the payload JSON for every share token, not only the page; `api-check` inspects the raw `rpc/get_shared` HTTP body.

## PR 5c (share page)

- **Share links** (`/s/:token`, no sign-in): a topic link opens a read-only topic overview (name, description, page list, `link` snippets and boards), pages (`/s/:token/pages/:id`, Markdown with disabled checkboxes, page list, prev/next), snippets (`/s/:token/snippets/:id`, Copy) and view-only boards (`/s/:token/boards/:id`). Snippet and board links open that single item. Private items and notes never show; links inside shared Markdown open only items in the share, everything else reads "Unavailable item". No edit controls, app navigation, progress or board export. `X-Robots-Tag: noindex` on `/s/*` (`vercel.json`).

## PR 5b (Supabase store, link-only model)

- **Link-only model**: visibility is `private` | `link`. The Friend role, friends list, "Viewing as" switch and `/shared` are gone; local data migrates to schema v2 (`friends` → `private`). Notes are never shared; pages are shared only through their topic's link; new pages are private.
- **SupabaseStore** behind `VITE_DATA_BACKEND` (see Setup), Owner magic-link sign-in (no sign-up), "No access" for any other account, Sign out.
- **One-time import** (Settings, Supabase mode): choose a JSON file holding the old `learning_hub_data` value; it is validated before anything is written and can be re-run safely.
- **Saving on tab close (M6)**: editors save when the page is hidden or closed, behind a synchronous draft backup that is restored on the next visit if the save never finished.

The phase notes below describe how features were first built; mentions of Friends there are historical.

Implemented through Phase 4:
- **Phase 1 — Shell**: Light and dark theme via `data-theme`, top bar with search and a menu (both redesigned in v2 step 2, see `docs/V2.md`), versioned async `DataStore` with separate `learning_hub_data`, `learning_hub_session`, and `learning_hub_prefs` keys, strict permissions & anonymous `/s/:shareToken`, Home dashboard (replaced by the library in v2 step 3), Quick Search (`Ctrl/Cmd+K`), Mock Sign-in, and Settings.
- **Phase 2 — Topics & Pages**:
  - **Topic Overview (`/topics/:topicId`)**: topic header with security icon, progress bar, Owner visibility selector, edit/delete topic modals, ordered page list with completion badges, effective-visibility hints, page reordering, and delete confirmation.
  - **Markdown Importer**: paste Markdown or upload a `.md` file; splits cleanly at top-level `## ` headings (ignoring fenced code blocks) with live preview, optional topic description extraction from preamble text, and choice of **Append** or **Replace**.
  - **Page Reader (`/topics/:topicId/:pageId`)**: breadcrumb top bar, numbered outline rail with per-user **"Mark as complete"** toggle (supported for both Owner and signed-in Friends), safe `react-markdown` + `remark-gfm` rendering (tables, `Tip`, `Warning`, and `Splunk analogy` callouts, `prism-react-renderer` syntax highlighting with plain-text fallback for `SPL` and Copy button), Previous/Next page navigation, and right-hand **"My notes on this page"** panel.
  - **Owner Split-View Editor**: side-by-side Markdown textarea and live preview with debounced autosave (`Saving… / Saved`) and `beforeunload` flush.
- **Phase 3 — Notes & Snippets**:
  - **Notes Workspace (`/notes`, `/notes/:id`)**: two-pane layout with `"Notes | Snippets"` tab bar, title/`#tag` filtering, Owner `+ New note`, Write / Split / Preview switcher (defaults to Split on desktop, Write on mobile), formatting toolbar (Heading, Bold, Italic, Checklist, Code block, Image by URL, Link whiteboard), AST-line-mapped interactive GFM checklists (supporting nested and numbered task items), one-click **"Save as snippet"** on fenced code blocks (creates a Private snippet inheriting code, language, normalized tags, and topic only, with toast `"View snippet"` link), debounced autosave with `beforeunload` flush, and clean read-only Friend view.
  - **Snippets Library (`/snippets`, `/snippets/:id`)**: two-pane layout with search, language, and tag filters; lazy-loaded native CodeMirror 6 editor supporting `bash`, `yaml`, `json`, `ini`, `python`, `powershell`, `sql`, plus clean plain-text fallback for `spl` and `plaintext`; one-click Copy; normalized tags (trimmed, lowercased, stripped leading `#`, deduplicated); Markdown description with Write/Preview toggle; debounced autosave with `beforeunload` flush; and syntax-highlighted read-only Friend view.
  - **Link & Token Hardening**: changing visibility away from `'link'` clears `shareToken` across Topics, Pages, Notes, and Snippets; internal Markdown links (`/boards/:id`, `/topics/...`, `/notes/:id`, `/snippets/:id`) resolve titles against viewer-accessible data and display `"Unavailable item"` with no title leaked when inaccessible.

- **Phase 4 — Whiteboards** (`@excalidraw/excalidraw` 0.18.1 on React 19):
  - **Boards list (`/boards`)**: title, visibility, linked topic (or `"Unavailable item"`), relative update time, Owner **New board** and **Delete** (with confirm), empty states.
  - **Board screen (`/boards/:id`)**: lazy-loaded full-area canvas; top bar with title, linked topic/page, **Export PNG**, visibility and Owner-only **Share**; debounced scene autosave (~800 ms, skips unchanged scenes, flushes on leave and tab close, error toast, warning over 1 MB); read-only canvas for Friends; canvas light/dark follows the app theme; text re-measured once fonts load.
  - **Locked-down canvas**: all fonts (incl. CJK) self-hosted, zero CDN requests; image tool, embeds, library, Mermaid/AI tools, Open, Reset canvas and Excalidraw's external links are off.

See `docs/SPEC.md` for the spec and project rules, and `docs/ARCHITECTURE.md` for how the code is put together and the open audit items.

## Folder Structure

```text
docs/                      # SPEC.md, ARCHITECTURE.md
scripts/                   # copy-excalidraw-assets.mjs (pre-dev/build), check-excalidraw-assets.mjs (post-build), leak-check.mjs
src/
  main.tsx, App.tsx, routes.tsx
  types/
    models.ts              # Shared domain interfaces and DTO types
  data/
    envelope.ts            # Versioned localStorage envelope (v2 migration), session, prefs and draft backups
    drafts.ts              # saveWithDraft / takeDraft (M6)
    ownerImport.ts         # Backup file parsing + validation for the one-time Owner import
    supabaseStore.ts       # SupabaseStore (DataStore on Supabase; supabase-js loaded lazily)
    htmlDocuments.ts       # HTML documents: limits and checks on stored files
    search.ts              # Local twin of the Owner-only search_workspace
    exportData.ts          # JSON / Markdown / images export builders
    topicMutations.ts      # Pure topic, page, Markdown import, and progress mutations
    noteSnippetMutations.ts# Pure note & snippet mutations (tag normalization, shareToken revocation)
    seed.ts                # Generic sample topics, pages, notes, snippets, whiteboard, progress
    whiteboardMutations.ts # Pure whiteboard update/delete (shareToken revocation, topic/page consistency)
    store.ts               # Async DataStore interface, LocalStorageStore, backend selection (VITE_DATA_BACKEND)
  auth/
    permissions.ts         # Centralized canView / canViewPage / canEdit / canTrackProgress / share-token checks
    AuthContext.tsx        # Current Owner (via DataStore), sign-in / sign-out, No access state
  context/
    ThemeContext.tsx       # Follows data-theme (light, dark); public/theme.js sets it before first paint
    ToastContext.tsx       # Accessible toast notifications with optional action button
  components/
    AppShell.tsx, TopBar.tsx, ThemeToggle.tsx, TopicIcon.tsx, Cover.tsx, Chip.tsx
    Button.tsx, ButtonLink.tsx, Modal.tsx, VisibilityBadge.tsx, VisibilitySelect.tsx, EmptyState.tsx, PhasePlaceholder.tsx, NewTopicModal.tsx
    MarkdownRenderer.tsx, CodeBlock.tsx, ItemEmbed.tsx, BoardPreview.tsx, NotesSnippetsTabs.tsx, TagEditor.tsx
  features/
    auth/                  # SignInPage (demo button or magic link), AuthErrorScreen (recovery, No access)
    library/               # LibraryPage: covers, topic filter, continue reading
    upload/                # UploadPage: choose, check, saved
    editor/                # MarkdownField (editor + Markdown toggle), MarkdownEditor (lazy Milkdown), slash menu, embed blocks, noteAnchors + notesPlugin (inline-note highlights)
    topics/                # TopicOverviewPage, PageReaderPage, HtmlDocumentPage, PageSwitcher, PageNotesPanel (notes drawer), InlineNotes (note popover), PageInlineEditor, EditTopicModal, MarkdownImportModal
    notes/                 # NotesPage, NoteEditorPane, NoteInsertImageModal
    snippets/              # SnippetsPage, SnippetEditorPane, CodeMirrorEditor (lazy-loaded)
    whiteboards/           # WhiteboardsListPage, WhiteboardPage, WhiteboardCanvas (lazy Excalidraw), sceneAutosave, textRemeasure
    sharing/               # anonymous share views: PublicSharePage (layout, one fetch per token) + SharedViews
    search/                # QuickSearchModal, SearchPage, SearchExcerpt, useSearch
    settings/              # SettingsPage, ExportCard, ImportCard, MediaStorageCard
  hooks/
    useAsyncResource.ts, useLibraryData.ts, useTopicData.ts
    useNotesData.ts, useSnippetsData.ts, useInternalLinkResolver.ts
  utils/
    dates.ts, pageHide.ts, covers.ts, documentFile.ts, documentExcerpt.ts, markdownImport.ts, itemBlock.ts, snippetLanguages.ts, tags.ts, zip.ts, saveFile.ts
  styles/
    tokens.css, global.css
```

## Data Model

Every content record extends `Base`:
- `id` (`crypto.randomUUID()`), `ownerId`, `visibility` (`'private' | 'link'`), optional `shareToken`, `createdAt`, `updatedAt` (ISO strings).

Collections stored in `learning_hub_data` (`schemaVersion: 2`; v1 data migrates on read). Supabase holds the same records in tables (see `supabase/migrations/`):
- `users`: `{ id, name, email }` (the Owner only)
- `topics`: `Base & { name, description, color, icon?, order }`
- `pages`: `Base & { topicId, title, contentMd, order, format, cover? }` without `shareToken`; for `format: 'html'` the file itself is under `learning_hub_html` (table `page_html`) and `contentMd` is its search text
- `notes`: `{ id, ownerId, title, contentMd, tags, topicId?, pageId?, anchor?: { quote, prefix, suffix }, createdAt, updatedAt }` (no visibility, never shared; `anchor` only on inline notes)
- `snippets`: `Base & { title, language, code, description, tags, topicId? }`
- `whiteboards`: `Base & { title, scene, topicId?, pageId? }`
- `progress`: `{ userId, pageId, completedAt }`

### Visibility Rules
- **Owner** (the only account) can view and edit all owned items; nobody else signs in.
- **Share links**: a topic link opens the topic's `link` pages and its `link` snippets and boards ; snippets and boards also have links of their own. Notes are never shared.
- **Pages** have no link of their own and are private by default, also in `link` topics. A page's effective visibility is the stricter of its topic and itself.
- **Share token revocation**: leaving `'link'` clears `shareToken`; coming back issues a new one, so old URLs stay dead. With Supabase the database issues and clears tokens.
- Linked topic/page titles and internal Markdown links (`/boards/:id`, `/topics/...`) render as `"Unavailable item"` whenever the viewer cannot access the target.

## Known Limitations & Phase 5+ Notes

- **Unreadable saved data**: if `learning_hub_data` can't be parsed or has an unknown schema version, the app offers "Back up and reset"; the raw value is kept under `learning_hub_data_backup` in the same browser.

- **Local mode is a demo**: data stays in the browser and "Continue as demo Owner" is a mock sign-in. Production runs on Supabase with magic-link sign-in.
- **Images**: the weekly database backup does not include image files; use Settings → Export → Images. The 1 GB quota is checked in the browser only. Whiteboard images stay off.
- **Share-link viewers have no progress** (deferred).
- **Local mode storage is `localStorage` (~5 MB)**: boards warn the Owner past 1 MB. Whiteboard images stay off until Supabase Storage.
- **Board limits**: the board screen is not yet tuned below 900 px (PR 9c).
- **CSP console noise (accepted)**: every board load logs about 230 errors like ``Loading the font 'https://esm.sh/…' violates … font-src``. Excalidraw lists esm.sh as the last fallback for each font; the CSP blocks those before they leave the browser (the leak check fails if one gets through), and every font loads from the app origin.
- **No glyph subsetting (accepted)**: Excalidraw's font subsetting needs `'unsafe-eval'`, which the CSP does not allow, so board previews embed whole fonts instead of subsets (about 30 kB more per preview, in memory only) and log `Skipped glyph subsetting`. The subsetting worker already failed in production builds before the CSP. PNG export does not subset fonts and is not affected.
