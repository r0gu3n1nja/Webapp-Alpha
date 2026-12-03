-- PR 6d: inline notes. A note may carry an anchor into its page's text: the quoted text plus up to
-- 64 characters on each side, used only to find and highlight the quote. The page Markdown is never
-- changed. Owner-only RLS on notes is unchanged, and get_shared never returns notes.
-- No "anchor requires page_id" rule: deleting a page sets page_id to null on its notes, and that
-- rule would block the delete. The app ignores an anchor on a note without a page.
-- Twin of isNoteAnchor in src/data/noteSnippetMutations.ts.

alter table public.notes
  add column anchor jsonb,
  add constraint notes_anchor_shape check (
    anchor is null or (
      jsonb_typeof(anchor) = 'object'
      and anchor ?& array['quote', 'prefix', 'suffix']
      and anchor - 'quote' - 'prefix' - 'suffix' = '{}'::jsonb
      and jsonb_typeof(anchor->'quote') = 'string'
      and jsonb_typeof(anchor->'prefix') = 'string'
      and jsonb_typeof(anchor->'suffix') = 'string'
      and char_length(anchor->>'quote') between 1 and 1000
      and char_length(anchor->>'prefix') <= 64
      and char_length(anchor->>'suffix') <= 64
    )
  );
