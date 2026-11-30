# Learning Hub

A personal, client-side study workspace for organizing technical learning into **Topics → Pages**, taking **Notes**, storing **Code/Config Snippets**, and sketching **Whiteboards**, with read-only sharing for signed-in friends and anonymous link viewers.

## Setup

```bash
npm install
npm run dev      # starts local Vite dev server on port 3000
npm run lint     # runs strict TypeScript type-checking (tsc --noEmit)
npm test         # runs the Vitest suite once
npm run build    # builds production bundle to dist/
```

Database (Supabase, schema only so far — the app still runs on `LocalStorageStore`): migrations live in `supabase/migrations/` and are applied to the hosted project by the Supabase GitHub integration when a PR merges to `main`. To run the database tests locally (needs Docker and the Supabase CLI):

```bash
supabase start            # local stack, applies all migrations
supabase db reset         # empty database (the pgTAP tests use fixed ids)
supabase test db          # pgTAP: RLS, grants, share tokens, get_shared
```

`supabase/api-check/` holds an HTTP check against the local stack (see the CI `supabase` job for the exact commands). `supabase/config.toml` is for the local stack only; never push it to the hosted project.

Hosting: Vercel Hobby, connected to GitHub, with a preview deploy per branch. `vercel.json` (SPA rewrite to `/index.html`) is the only host-specific file.

`npm run dev` and `npm run build` first copy Excalidraw's fonts into `public/excalidraw-assets/` (git-ignored, `scripts/copy-excalidraw-assets.mjs`); `npm run build` then fails if any font is missing from `dist/excalidraw-assets/` (`scripts/check-excalidraw-assets.mjs`).

## Current Status — Phase 4 (Whiteboards)

Implemented through Phase 4:
- **Phase 1 — Shell + Multi-Theme Cyber UI**: Three switchable themes via `data-theme` (**Cyber Lab**, **Hacker Terminal**, **Cyber Blueprint**), responsive collapsible sidebar (`260px`, drawer under `900px`), versioned async `DataStore` with separate `learning_hub_data`, `learning_hub_session`, and `learning_hub_prefs` keys, strict permissions & anonymous `/s/:shareToken`, Home dashboard with grounded Study Rank, Quick Search (`Ctrl/Cmd+K`), Mock Sign-in, and Settings.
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
scripts/                   # copy-excalidraw-assets.mjs (pre-dev/build), check-excalidraw-assets.mjs (post-build)
src/
  main.tsx, App.tsx, routes.tsx
  types/
    models.ts              # Shared domain interfaces, theme metadata, and DTO types
  data/
    envelope.ts            # Versioned localStorage envelope + separate session & prefs storage
    queries.ts             # Authorized topic progress summaries and search queries
    topicMutations.ts      # Pure topic, page, Markdown import, and progress mutations
    noteSnippetMutations.ts# Pure note & snippet mutations (tag normalization, shareToken revocation)
    seed.ts                # Generic sample topics, pages, notes, snippets, whiteboard, progress
    whiteboardMutations.ts # Pure whiteboard update/delete (shareToken revocation, topic/page consistency)
    store.ts               # Async DataStore interface + LocalStorageStore implementation
  auth/
    permissions.ts         # Centralized canView / canViewPage / canEdit / canTrackProgress / share-token checks
    AuthContext.tsx        # Mock user session + Owner "Viewing as" role override
  context/
    ThemeContext.tsx       # Multi-theme data-theme attribute provider (cyber-lab, terminal, blueprint)
    ToastContext.tsx       # Accessible toast notifications with optional action button
  components/
    AppShell.tsx, Sidebar.tsx, ThemeSwitcher.tsx, TopicIcon.tsx
    Button.tsx, Modal.tsx, VisibilityBadge.tsx, VisibilitySelect.tsx, EmptyState.tsx, PhasePlaceholder.tsx, NewTopicModal.tsx
    MarkdownRenderer.tsx, CodeBlock.tsx, NotesSnippetsTabs.tsx, TagEditor.tsx
  features/
    auth/                  # SignInPage, AuthErrorScreen (unreadable-data recovery)
    home/                  # HomePage, TopicProgressCard
    topics/                # TopicOverviewPage, PageReaderPage, PageOutlineRail, PageNotesPanel, PageSplitEditor, EditTopicModal, MarkdownImportModal
    notes/                 # NotesPage, NoteEditorPane, NoteInsertImageModal, NoteLinkWhiteboardModal
    snippets/              # SnippetsPage, SnippetEditorPane, CodeMirrorEditor (lazy-loaded)
    whiteboards/           # WhiteboardsListPage, WhiteboardPage, WhiteboardCanvas (lazy Excalidraw), sceneAutosave, textRemeasure
    sharing/               # SharedPlaceholderPage, anonymous PublicSharePage (Phase 5)
    search/                # QuickSearchModal
    settings/              # SettingsPage
  hooks/
    useAsyncResource.ts, useTopics.ts, useHomeData.ts, useTopicData.ts, useFriends.ts
    useNotesData.ts, useSnippetsData.ts, useInternalLinkResolver.ts
  utils/
    dates.ts, studyRank.ts, markdownImport.ts, markdownChecklist.ts, markdownToolbar.ts, snippetLanguages.ts, tags.ts
  styles/
    tokens.css, global.css
```

## Data Model

Every content record extends `Base`:
- `id` (`crypto.randomUUID()`), `ownerId`, `visibility` (`'private' | 'friends' | 'link'`), optional `shareToken`, `createdAt`, `updatedAt` (ISO strings).

Collections stored in `learning_hub_data` (`schemaVersion: 1`):
- `users`: `{ id, name, email, role: 'owner' | 'friend' }`
- `friends`: `{ id, name, email }`
- `topics`: `Base & { name, description, color, order }`
- `pages`: `Base & { topicId, title, contentMd, order }`
- `notes`: `Base & { title, contentMd, tags, topicId?, pageId? }`
- `snippets`: `Base & { title, language, code, description, tags, topicId? }`
- `whiteboards`: `Base & { title, scene, topicId?, pageId? }`
- `progress`: `{ userId, pageId, completedAt }`

### Visibility Rules
- **Owner** can view and edit all owned items.
- **Friend** (or Owner using "Viewing as: Friend") is strictly read-only on content and sees only `friends` or `link` items (Friends may still track their own per-user page completion progress).
- **Page inheritance**: a page's effective visibility is the stricter of its parent topic and the page itself (`private` < `friends` < `link`). A link share on a page inside a `private` (or `friends`) topic does not open.
- **Share token revocation**: switching visibility away from `'link'` clears `shareToken` so previously shared URLs stop working immediately.
- **Notes, snippets, and whiteboards** do not inherit topic visibility, and linked topic/page titles or internal Markdown links (`/boards/:id`, `/topics/...`) are omitted or rendered as `"Unavailable item"` whenever the viewer cannot access the target.

## Known Limitations & Phase 5+ Notes

- **Unreadable saved data**: if `learning_hub_data` can't be parsed or has an unknown schema version, the app offers "Back up and reset"; the raw value is kept under `learning_hub_data_backup` in the same browser.

- **Client-side mock auth**: Profiles and friend access are local-only until a real backend (planned: Supabase) replaces `LocalStorageStore`.
- **Images in Notes (local image upload → Supabase Storage)**: Note images currently accept external `http://` / `https://` URLs only; local image uploads and binary attachments will be backed by Supabase Storage rather than `data:` URLs in `localStorage`.
- **Remaining planned screens (Phase 5)**: full Share dialog, `/shared` catalog, full `/s/:shareToken` renderer (shared boards included), and Settings friends CRUD / JSON & Markdown export/import.
- **Storage is still `localStorage` (~5 MB)**: IndexedDB was left out of Phase 4; boards warn the Owner past 1 MB. Whiteboard images stay off until Supabase Storage.
- **Board limits**: the board screen is not yet tuned below 900 px (Phase 6); Excalidraw's font-subsetting worker falls back to the main thread in production builds, so exporting very large boards is slower (Phase 6).
- **No Content Security Policy yet**: a full CSP comes later as Vercel security headers in `vercel.json` (Phase 7).
