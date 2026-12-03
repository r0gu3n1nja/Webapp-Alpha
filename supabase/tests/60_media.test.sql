-- PR 7: the private `media` bucket and its storage.objects policies.
-- Rows are inserted straight into storage.objects (no files): these tests check who may see,
-- add and remove rows; the Storage API applies the same policies over HTTP (api-check.mjs).
begin;
select plan(26);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'owner@test.local', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'stranger@test.local', 'authenticated', 'authenticated');
insert into public.app_owner (owner_id) values ('11111111-1111-1111-1111-111111111111');

-- Topics: one shared, one private. Each image name below is referenced from exactly one place.
insert into public.topics (id, owner_id, name, color, visibility) values
  ('a0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Link topic', '#14B8A6', 'link'),
  ('a0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'PRIVATE topic', '#14B8A6', 'private');
insert into public.pages (owner_id, topic_id, title, content_md, visibility) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000001', 'Shared page',
   'Look: ![a](media:00000000-0000-4000-8000-000000000001.webp)', 'link'),
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000001', 'PRIVATE page',
   '![b](media:00000000-0000-4000-8000-000000000002.webp)', 'private'),
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000002', 'Link page in a private topic',
   '![c](media:00000000-0000-4000-8000-000000000003.jpg)', 'link');
insert into public.notes (owner_id, title, content_md) values
  ('11111111-1111-1111-1111-111111111111', 'PRIVATE note', '![d](media:00000000-0000-4000-8000-000000000004.webp)');
insert into public.snippets (id, owner_id, title, language, code, description, visibility) values
  ('d0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Link snippet', 'bash', 'x',
   '![e](media:00000000-0000-4000-8000-000000000005.webp)', 'link'),
  ('d0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'PRIVATE snippet', 'bash', 'x',
   '![f](media:00000000-0000-4000-8000-000000000006.webp)', 'private');

-- Files as the Storage API would record them (owner_id = the uploader's id).
insert into storage.objects (bucket_id, name, owner_id, metadata) values
  ('media', '00000000-0000-4000-8000-000000000001.webp', '11111111-1111-1111-1111-111111111111', '{"size": 1000}'),
  ('media', '00000000-0000-4000-8000-000000000002.webp', '11111111-1111-1111-1111-111111111111', '{"size": 2000}'),
  ('media', '00000000-0000-4000-8000-000000000003.jpg', '11111111-1111-1111-1111-111111111111', '{"size": 3000}'),
  ('media', '00000000-0000-4000-8000-000000000004.webp', '11111111-1111-1111-1111-111111111111', '{"size": 4000}'),
  ('media', '00000000-0000-4000-8000-000000000005.webp', '11111111-1111-1111-1111-111111111111', '{"size": 5000}'),
  ('media', '00000000-0000-4000-8000-000000000006.webp', '11111111-1111-1111-1111-111111111111', '{"size": 6000}'),
  ('media', '00000000-0000-4000-8000-000000000007.webp', '11111111-1111-1111-1111-111111111111', '{"size": 7000}');

-- ---------- Bucket ----------
select is(
  (select row(public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'media'),
  row(false, 2097152::bigint, array['image/webp', 'image/jpeg'])::text,
  'media bucket: private, 2 MB, WebP and JPEG only'
);
select is(
  (select array_agg(format('%s:%s:%s', policyname, cmd, roles::text) order by policyname)
   from pg_policies where schemaname = 'storage' and tablename = 'objects'),
  array[
    'media_owner_delete:DELETE:{authenticated}', 'media_owner_insert:INSERT:{authenticated}',
    'media_owner_select:SELECT:{authenticated}', 'media_shared_select:SELECT:{anon,authenticated}'
  ],
  'storage.objects: exactly the four media policies, no update policy'
);

-- ---------- Anonymous ----------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(
  (select array_agg(name order by name) from storage.objects),
  array['00000000-0000-4000-8000-000000000001.webp', '00000000-0000-4000-8000-000000000005.webp'],
  'anon sees only files referenced by a link page in a link topic or a link snippet'
);
select is((select count(*)::int from storage.objects where name like '%0002%'), 0, 'anon: not from a private page in a link topic');
select is((select count(*)::int from storage.objects where name like '%0003%'), 0, 'anon: not from a link page in a private topic');
select is((select count(*)::int from storage.objects where name like '%0004%'), 0, 'anon: never from a note');
select is((select count(*)::int from storage.objects where name like '%0006%'), 0, 'anon: not from a private snippet');
select is((select count(*)::int from storage.objects where name like '%0007%'), 0, 'anon: not an unreferenced file');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('media', '00000000-0000-4000-8000-0000000000a1.webp')$$,
  '42501', null, 'anon cannot upload');
delete from storage.objects;
select throws_ok($$select public.list_media()$$, '42501', null, 'anon cannot run list_media');

-- ---------- Signed-in stranger ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is(
  (select array_agg(name order by name) from storage.objects),
  array['00000000-0000-4000-8000-000000000001.webp', '00000000-0000-4000-8000-000000000005.webp'],
  'stranger sees only what anon sees'
);
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('media', '00000000-0000-4000-8000-0000000000a2.webp', '22222222-2222-2222-2222-222222222222')$$,
  '42501', null, 'stranger cannot upload');
delete from storage.objects;
update storage.objects set name = name;
select is((select count(*)::int from public.list_media()), 0, 'stranger: list_media is empty (shared files are not theirs)');

-- ---------- Owner ----------
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select is((select count(*)::int from storage.objects), 7, 'nothing was deleted by anon or the stranger; the Owner sees every file');
select is(
  (select array_agg(size order by name) from public.list_media()),
  array[1000, 2000, 3000, 4000, 5000, 6000, 7000]::bigint[],
  'list_media: the Owner''s files with their sizes'
);
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('media', '00000000-0000-4000-8000-0000000000a3.webp', '11111111-1111-1111-1111-111111111111')$$,
  'owner uploads a <uuid>.webp');
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('media', '00000000-0000-4000-8000-0000000000a4.jpg', '11111111-1111-1111-1111-111111111111')$$,
  'owner uploads a <uuid>.jpg');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('media', '11111111-1111-1111-1111-111111111111/00000000-0000-4000-8000-0000000000a5.webp', '11111111-1111-1111-1111-111111111111')$$,
  '42501', null, 'owner: no folders (no owner id in paths)');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('media', 'photo.png', '11111111-1111-1111-1111-111111111111')$$,
  '42501', null, 'owner: names must be <uuid>.webp or <uuid>.jpg');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('other', '00000000-0000-4000-8000-0000000000a6.webp', '11111111-1111-1111-1111-111111111111')$$,
  '42501', null, 'owner: only the media bucket');
update storage.objects set metadata = '{"size": 1}' where name = '00000000-0000-4000-8000-000000000007.webp';
select is((select metadata->>'size' from storage.objects where name = '00000000-0000-4000-8000-000000000007.webp'), '7000', 'owner: no overwrite (no update policy)');
delete from storage.objects where name = '00000000-0000-4000-8000-000000000007.webp';
select is((select count(*)::int from storage.objects where name = '00000000-0000-4000-8000-000000000007.webp'), 0, 'owner deletes a file');

-- ---------- Sharing follows the content ----------
reset role;
update public.pages set visibility = 'private' where title = 'Shared page';
update public.snippets set description = 'no image any more' where id = 'd0000000-0000-0000-0000-000000000001';
update public.topics set visibility = 'link' where id = 'a0000000-0000-0000-0000-000000000002';
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(
  (select array_agg(name order by name) from storage.objects),
  array['00000000-0000-4000-8000-000000000003.jpg'],
  'anon: unsharing a page or removing an image ends access; sharing a topic opens its link pages'
);
reset role;
select is(private.media_is_shared(''), false, 'media_is_shared: an empty name matches nothing');
select is(private.media_is_shared('00000000-0000-4000-8000-000000000003'), false, 'media_is_shared: a bare id (no extension) matches nothing');
select is(private.media_is_shared('00000000-0000-4000-8000-000000000003.jpg'), true, 'media_is_shared: positive control');

select * from finish();
rollback;
