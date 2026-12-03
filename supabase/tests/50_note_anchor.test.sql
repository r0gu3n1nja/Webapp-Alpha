-- notes.anchor (PR 6d): shape enforced by a check constraint; Owner-only like the rest of the row.
begin;
select plan(16);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'owner@test.local', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'stranger@test.local', 'authenticated', 'authenticated');
insert into public.app_owner (owner_id) values ('11111111-1111-1111-1111-111111111111');
insert into public.topics (id, owner_id, name, color) values
  ('a0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Topic', '#14B8A6');
insert into public.pages (id, owner_id, topic_id, title) values
  ('b0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000001', 'Page');

-- ---------- Owner ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select lives_ok($$insert into public.notes (id, title, topic_id, page_id, anchor)
  values ('c0000000-0000-0000-0000-000000000001', 'Anchored', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001',
  '{"quote":"PRIVATE-quote","prefix":"before ","suffix":" after"}')$$, 'owner: insert a note with an anchor');
select is((select anchor->>'quote' from public.notes where id = 'c0000000-0000-0000-0000-000000000001'), 'PRIVATE-quote', 'owner: anchor stored');
select lives_ok($$insert into public.notes (id, title) values ('c0000000-0000-0000-0000-000000000002', 'Plain')$$, 'owner: anchor is optional');
select is((select anchor from public.notes where id = 'c0000000-0000-0000-0000-000000000002'), null, 'owner: anchor defaults to null');
select lives_ok($$insert into public.notes (title, anchor)
  values ('Edges', jsonb_build_object('quote', repeat('q', 1000), 'prefix', repeat('p', 64), 'suffix', ''))$$, 'owner: 1000-char quote, 64-char prefix, empty suffix');

select throws_ok($$insert into public.notes (title, anchor) values ('x', '"quote"')$$, '23514', null, 'anchor must be an object');
select throws_ok($$insert into public.notes (title, anchor) values ('x', '{"quote":"q","prefix":""}')$$, '23514', null, 'anchor needs all three keys');
select throws_ok($$insert into public.notes (title, anchor) values ('x', '{"quote":"q","prefix":"","suffix":"","extra":"PRIVATE"}')$$, '23514', null, 'anchor rejects extra keys');
select throws_ok($$insert into public.notes (title, anchor) values ('x', '{"quote":"","prefix":"","suffix":""}')$$, '23514', null, 'anchor quote must not be empty');
select throws_ok($$insert into public.notes (title, anchor) values ('x', '{"quote":1,"prefix":"","suffix":""}')$$, '23514', null, 'anchor values must be strings');
select throws_ok($$insert into public.notes (title, anchor) values ('x', jsonb_build_object('quote', repeat('q', 1001), 'prefix', '', 'suffix', ''))$$, '23514', null, 'anchor quote at most 1000 characters');
select throws_ok($$insert into public.notes (title, anchor) values ('x', jsonb_build_object('quote', 'q', 'prefix', repeat('p', 65), 'suffix', ''))$$, '23514', null, 'anchor prefix at most 64 characters');
select throws_ok($$update public.notes set anchor = '{"quote":"q","prefix":"","suffix":[]}' where id = 'c0000000-0000-0000-0000-000000000001'$$, '23514', null, 'updates are checked too');

-- ---------- Signed-in stranger ----------
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is((select count(*)::int from public.notes where anchor is not null), 0, 'stranger: reads no anchors');
update public.notes set anchor = null where id = 'c0000000-0000-0000-0000-000000000001';

-- ---------- Anonymous ----------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select anchor from public.notes$$, '42501', null, 'anon: cannot read notes');

reset role;
select is((select anchor->>'quote' from public.notes where id = 'c0000000-0000-0000-0000-000000000001'), 'PRIVATE-quote', 'stranger update changed nothing');

select * from finish();
rollback;
