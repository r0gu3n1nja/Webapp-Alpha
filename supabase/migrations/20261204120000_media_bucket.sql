-- PR 7: images in Supabase Storage.
-- A private bucket `media`: 2 MB per file, WebP or JPEG only (the browser compresses and re-encodes).
-- Files sit at the bucket root as `<uuid>.webp|jpg` (no owner id in the path: paths appear in shared
-- Markdown as `media:<name>`). Ownership is Storage's own `owner_id` column.
--
-- Access:
--   * the Owner uploads (insert), reads and deletes their own files; nobody updates (no overwrite);
--   * anyone (anon included) may read a file only while it is referenced from something currently
--     shared: a `link` page in a `link` topic, or a `link` snippet's description. Notes never count.
--     Reading = asking Storage for a short-lived signed URL; the bucket has no public URLs.
--   Access follows "currently shared", not the share token: after a link is rotated, someone who kept a
--   file name can still sign it while the page stays shared (accepted 2026-12-03; names are random UUIDs).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 2097152, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Not exposed by the Data API (only `public` is), so this helper can't be called over REST.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- True when `media:<p_name>` appears in something currently shared. Twin of isMediaShared
-- in src/data/media.ts.
create function private.media_is_shared(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'
    and (
      exists (
        select 1
        from public.pages p
        join public.topics t on t.id = p.topic_id
        where p.visibility = 'link' and t.visibility = 'link'
          and strpos(p.content_md, 'media:' || p_name) > 0
      )
      or exists (
        select 1
        from public.snippets s
        where s.visibility = 'link'
          and strpos(s.description, 'media:' || p_name) > 0
      )
    );
$$;

revoke execute on function private.media_is_shared(text) from public, anon, authenticated;
-- Policies run with the caller's rights, so the roles that read storage need to execute it.
grant execute on function private.media_is_shared(text) to anon, authenticated;

create policy media_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'media'
    and (select public.is_owner())
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'
  );

create policy media_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'media' and owner_id = (select auth.uid())::text and (select public.is_owner()));

create policy media_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'media' and owner_id = (select auth.uid())::text and (select public.is_owner()));

create policy media_shared_select on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'media' and private.media_is_shared(name));

-- The Owner's files with their size, for Settings (usage, unused files). Runs with the caller's
-- rights, so RLS applies; the owner filter keeps out shared files of any other account.
create function public.list_media()
returns table (name text, size bigint, created_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select o.name, coalesce((o.metadata->>'size')::bigint, 0), o.created_at
  from storage.objects o
  where o.bucket_id = 'media' and o.owner_id = (select auth.uid())::text
  order by o.created_at;
$$;

revoke execute on function public.list_media() from public, anon, authenticated;
grant execute on function public.list_media() to authenticated;
