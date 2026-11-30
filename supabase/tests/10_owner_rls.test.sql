-- Owner-only RLS: the Owner has full access; a signed-in stranger and anon get nothing.
begin;
select plan(39);

-- Users (as postgres). Owner = ...1111, stranger = ...2222.
insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'owner@test.local', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'stranger@test.local', 'authenticated', 'authenticated');
insert into public.app_owner (owner_id) values ('11111111-1111-1111-1111-111111111111');

-- A topic owned by the stranger (bypassing RLS) to prove pages need an owned topic.
insert into public.topics (id, owner_id, name, color)
values ('a0000000-0000-0000-0000-00000000000f', '22222222-2222-2222-2222-222222222222', 'Stranger topic', '#000000');

-- ---------- Owner ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select is(public.is_owner(), true, 'owner: is_owner() is true');

select lives_ok($$insert into public.topics (id, name, color, visibility)
  values ('a0000000-0000-0000-0000-000000000001', 'Topic', '#14B8A6', 'link')$$, 'owner: insert topic');
select lives_ok($$insert into public.pages (id, topic_id, title)
  values ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Page')$$, 'owner: insert page');
select lives_ok($$insert into public.notes (id, title, topic_id, page_id)
  values ('c0000000-0000-0000-0000-000000000001', 'Note', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001')$$, 'owner: insert note');
select lives_ok($$insert into public.snippets (id, title, topic_id)
  values ('d0000000-0000-0000-0000-000000000001', 'Snippet', 'a0000000-0000-0000-0000-000000000001')$$, 'owner: insert snippet');
select lives_ok($$insert into public.whiteboards (id, title, topic_id, page_id)
  values ('e0000000-0000-0000-0000-000000000001', 'Board', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001')$$, 'owner: insert whiteboard');
select lives_ok($$insert into public.progress (page_id)
  values ('b0000000-0000-0000-0000-000000000001')$$, 'owner: insert progress');

select is((select owner_id from public.topics where id = 'a0000000-0000-0000-0000-000000000001'),
  '11111111-1111-1111-1111-111111111111'::uuid, 'owner: owner_id defaults to auth.uid()');
select is((select visibility from public.pages where id = 'b0000000-0000-0000-0000-000000000001'),
  'private', 'owner: new pages default to private, even in a link topic');

select lives_ok($$update public.topics set name = 'Topic renamed' where id = 'a0000000-0000-0000-0000-000000000001'$$, 'owner: update topic');
select is((select name from public.topics where id = 'a0000000-0000-0000-0000-000000000001'), 'Topic renamed', 'owner: update applied');
select is((select count(*)::int from public.topics), 1, 'owner: sees own topic only (not the stranger''s)');

select throws_ok($$insert into public.topics (name, color, owner_id)
  values ('Hijack', '#000000', '22222222-2222-2222-2222-222222222222')$$, '42501', null, 'owner: cannot insert a row owned by someone else');
select throws_ok($$update public.topics set owner_id = '22222222-2222-2222-2222-222222222222'
  where id = 'a0000000-0000-0000-0000-000000000001'$$, '42501', null, 'owner: cannot hand a row to someone else');
select throws_ok($$insert into public.progress (user_id, page_id)
  values ('22222222-2222-2222-2222-222222222222', 'b0000000-0000-0000-0000-000000000001')$$, '42501', null, 'owner: cannot write progress for another user');
select throws_ok($$insert into public.pages (topic_id, title)
  values ('a0000000-0000-0000-0000-00000000000f', 'Page in foreign topic')$$, '42501', null, 'owner: cannot add a page to a topic they do not own');
select throws_ok($$select * from public.app_owner$$, '42501', null, 'owner: cannot read app_owner');
select throws_ok($$insert into public.app_owner (owner_id) values ('22222222-2222-2222-2222-222222222222')$$, '42501', null, 'owner: cannot write app_owner');

-- ---------- Signed-in stranger ----------
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

select is(public.is_owner(), false, 'stranger: is_owner() is false');
select is((select count(*)::int from public.topics), 0, 'stranger: no topics (not even their own)');
select is((select count(*)::int from public.pages), 0, 'stranger: no pages');
select is((select count(*)::int from public.notes), 0, 'stranger: no notes');
select is((select count(*)::int from public.snippets), 0, 'stranger: no snippets');
select is((select count(*)::int from public.whiteboards), 0, 'stranger: no whiteboards');
select is((select count(*)::int from public.progress), 0, 'stranger: no progress');
select throws_ok($$insert into public.topics (name, color) values ('Mine', '#000000')$$, '42501', null, 'stranger: cannot insert');
select throws_ok($$insert into public.progress (page_id) values ('b0000000-0000-0000-0000-000000000001')$$, '42501', null, 'stranger: cannot insert progress');
select lives_ok($$update public.topics set name = 'hacked'$$, 'stranger: update runs but matches no rows');
select lives_ok($$delete from public.notes$$, 'stranger: delete runs but matches no rows');
select throws_ok($$select * from public.app_owner$$, '42501', null, 'stranger: cannot read app_owner');

-- ---------- Anonymous ----------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok($$select * from public.topics$$, '42501', null, 'anon: topics denied');
select throws_ok($$select * from public.pages$$, '42501', null, 'anon: pages denied');
select throws_ok($$select * from public.notes$$, '42501', null, 'anon: notes denied');
select throws_ok($$select * from public.snippets$$, '42501', null, 'anon: snippets denied');
select throws_ok($$select * from public.whiteboards$$, '42501', null, 'anon: whiteboards denied');
select throws_ok($$select * from public.progress$$, '42501', null, 'anon: progress denied');
select throws_ok($$select public.is_owner()$$, '42501', null, 'anon: is_owner() denied');

-- ---------- Verify as postgres ----------
reset role;
select is((select name from public.topics where id = 'a0000000-0000-0000-0000-000000000001'), 'Topic renamed', 'stranger update changed nothing');
select is((select count(*)::int from public.notes), 1, 'stranger delete removed nothing');

select * from finish();
rollback;
