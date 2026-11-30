-- Delete behaviour mirrors applyDeleteTopic / applyDeletePage; a board's page stays in its topic.
begin;
select plan(12);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'owner@test.local', 'authenticated', 'authenticated');
insert into public.app_owner (owner_id) values ('11111111-1111-1111-1111-111111111111');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

insert into public.topics (id, name, color) values
  ('a0000000-0000-0000-0000-000000000001', 'T', '#14B8A6'),
  ('a0000000-0000-0000-0000-000000000002', 'Other', '#14B8A6');
insert into public.pages (id, topic_id, title) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'P1'),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'P2');
insert into public.notes (id, title, topic_id, page_id) values
  ('c0000000-0000-0000-0000-000000000001', 'N', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001');
insert into public.snippets (id, title, topic_id) values
  ('d0000000-0000-0000-0000-000000000001', 'S', 'a0000000-0000-0000-0000-000000000001');
insert into public.whiteboards (id, title, topic_id, page_id) values
  ('e0000000-0000-0000-0000-000000000001', 'W1', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000002', 'W2', 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002');
insert into public.progress (page_id) values ('b0000000-0000-0000-0000-000000000001'), ('b0000000-0000-0000-0000-000000000002');

select throws_ok($$insert into public.whiteboards (title, topic_id, page_id)
  values ('Mismatch', 'a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001')$$,
  '23503', null, 'a board''s page must belong to its topic');
select throws_ok($$insert into public.notes (title, topic_id, page_id)
  values ('Mismatch', 'a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001')$$,
  '23503', null, 'a note''s page must belong to its topic');

-- Delete page P1: links to it are cleared, the topic link stays.
delete from public.pages where id = 'b0000000-0000-0000-0000-000000000001';
select is((select array[topic_id, page_id] from public.notes where id = 'c0000000-0000-0000-0000-000000000001'),
  array['a0000000-0000-0000-0000-000000000001'::uuid, null], 'page delete: note keeps topic, loses page');
select is((select array[topic_id, page_id] from public.whiteboards where id = 'e0000000-0000-0000-0000-000000000001'),
  array['a0000000-0000-0000-0000-000000000001'::uuid, null], 'page delete: board keeps topic, loses page');
select is((select count(*)::int from public.progress where page_id = 'b0000000-0000-0000-0000-000000000001'), 0, 'page delete: its progress is removed');
select is((select count(*)::int from public.progress), 1, 'page delete: other progress kept');

-- Delete topic T: pages and progress go; notes, snippets, boards are unlinked.
delete from public.topics where id = 'a0000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.pages), 0, 'topic delete: its pages are removed');
select is((select count(*)::int from public.progress), 0, 'topic delete: progress on its pages is removed');
select is((select array[topic_id, page_id] from public.notes where id = 'c0000000-0000-0000-0000-000000000001'),
  array[null, null]::uuid[], 'topic delete: note unlinked');
select is((select topic_id from public.snippets where id = 'd0000000-0000-0000-0000-000000000001'), null, 'topic delete: snippet unlinked');
select is((select array[topic_id, page_id] from public.whiteboards where id = 'e0000000-0000-0000-0000-000000000002'),
  array[null, null]::uuid[], 'topic delete: board unlinked from topic and page');
select is((select count(*)::int from public.notes) + (select count(*)::int from public.snippets) + (select count(*)::int from public.whiteboards),
  4, 'topic delete: notes, snippets and boards themselves are kept');

select * from finish();
rollback;
