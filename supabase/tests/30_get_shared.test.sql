-- get_shared / get_shared_board: only link items, display fields only, never notes.
-- Every private fixture carries the marker "PRIVATE-"; no response may contain it.
begin;
select plan(37);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'owner@test.local', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'stranger@test.local', 'authenticated', 'authenticated');
insert into public.app_owner (owner_id) values ('11111111-1111-1111-1111-111111111111');

-- Fixture (as postgres, so owner_id is explicit).
-- Topic A (link): link page A1, private page A2, link + private snippets,
-- link board on A1, link board on private A2, private board, a note.
insert into public.topics (id, owner_id, name, description, color, icon, visibility) values
  ('a0000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Shared topic', 'About', '#14B8A6', 'shield', 'link'),
  ('a0000000-0000-0000-0000-00000000000b', '11111111-1111-1111-1111-111111111111', 'PRIVATE-topic', 'PRIVATE-topic-description', '#DC2626', null, 'private');
insert into public.pages (id, owner_id, topic_id, title, content_md, sort_order, visibility) values
  ('b0000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Shared page', 'Shared body', 0, 'link'),
  ('b0000000-0000-0000-0000-0000000000a2', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'PRIVATE-page-title', 'PRIVATE-page-body', 1, 'private'),
  ('b0000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000b', 'PRIVATE-page-in-private-topic', 'PRIVATE-body', 0, 'link');
insert into public.snippets (id, owner_id, title, language, code, description, tags, topic_id, visibility) values
  ('d0000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'Shared snippet', 'bash', 'echo hi', 'Desc', '{cli}', 'a0000000-0000-0000-0000-00000000000a', 'link'),
  ('d0000000-0000-0000-0000-0000000000a2', '11111111-1111-1111-1111-111111111111', 'PRIVATE-snippet', 'bash', 'PRIVATE-code', '', '{}', 'a0000000-0000-0000-0000-00000000000a', 'private'),
  ('d0000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'Lone snippet', 'sql', 'select 1', '', '{}', 'a0000000-0000-0000-0000-00000000000b', 'link');
insert into public.whiteboards (id, owner_id, title, scene, topic_id, page_id, visibility) values
  ('e0000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'Shared board', '{"marker":"shared"}', 'a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-0000000000a1', 'link'),
  ('e0000000-0000-0000-0000-0000000000a2', '11111111-1111-1111-1111-111111111111', 'Board on private page', '{}', 'a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-0000000000a2', 'link'),
  ('e0000000-0000-0000-0000-0000000000a3', '11111111-1111-1111-1111-111111111111', 'PRIVATE-board', '{"marker":"PRIVATE-scene"}', 'a0000000-0000-0000-0000-00000000000a', null, 'private'),
  ('e0000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'Lone board', '{"marker":"lone"}', null, null, 'link');
insert into public.notes (id, owner_id, title, content_md, topic_id, page_id, anchor) values
  ('c0000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'PRIVATE-note', 'PRIVATE-note-body', 'a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-0000000000a1',
   '{"quote":"Shared","prefix":"PRIVATE-anchor-prefix","suffix":" body"}');

create table public.test_tokens (label text primary key, token text);
insert into public.test_tokens values
  ('topic', (select share_token::text from public.topics where id = 'a0000000-0000-0000-0000-00000000000a')),
  ('snippet', (select share_token::text from public.snippets where id = 'd0000000-0000-0000-0000-0000000000b1')),
  ('board', (select share_token::text from public.whiteboards where id = 'e0000000-0000-0000-0000-0000000000c1'));
create table public.test_results (label text primary key, result jsonb);
grant all on public.test_tokens, public.test_results to anon, authenticated;

-- ---------- Anonymous ----------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

insert into public.test_results values
  ('topic', public.get_shared((select token from public.test_tokens where label = 'topic'))),
  ('snippet', public.get_shared((select token from public.test_tokens where label = 'snippet'))),
  ('board', public.get_shared((select token from public.test_tokens where label = 'board')));

-- Topic bundle
select is((select result->>'kind' from public.test_results where label = 'topic'), 'topic', 'topic token: kind topic');
select is((select array_agg(k order by k) from public.test_results, jsonb_object_keys(result) k where label = 'topic'),
  array['boards', 'kind', 'pages', 'snippets', 'topic'], 'topic bundle: exact keys (no notes)');
select is((select array_agg(k order by k) from public.test_results, jsonb_object_keys(result->'topic') k where label = 'topic'),
  array['color', 'description', 'icon', 'name', 'updatedAt'], 'topic: display fields only');
select is((select result->'topic'->>'name' from public.test_results where label = 'topic'), 'Shared topic', 'topic: name');
select is((select array_agg(p->>'title') from public.test_results, jsonb_array_elements(result->'pages') p where label = 'topic'),
  array['Shared page'], 'pages: only link pages');
select is((select array_agg(k order by k) from public.test_results, jsonb_array_elements(result->'pages') p, jsonb_object_keys(p) k where label = 'topic'),
  array['contentMd', 'id', 'order', 'title', 'updatedAt'], 'pages: display fields only');
select is((select array_agg(s->>'title') from public.test_results, jsonb_array_elements(result->'snippets') s where label = 'topic'),
  array['Shared snippet'], 'snippets: only link snippets of this topic');
select is((select array_agg(k order by k) from public.test_results, jsonb_array_elements(result->'snippets') s, jsonb_object_keys(s) k where label = 'topic'),
  array['code', 'description', 'id', 'language', 'tags', 'title', 'updatedAt'], 'snippets: display fields only');
select is((select array_agg(b->>'title' order by b->>'title') from public.test_results, jsonb_array_elements(result->'boards') b where label = 'topic'),
  array['Board on private page', 'Shared board'], 'boards: only link boards of this topic');
select is((select array_agg(distinct k order by k) from public.test_results, jsonb_array_elements(result->'boards') b, jsonb_object_keys(b) k where label = 'topic'),
  array['id', 'pageId', 'title', 'updatedAt'], 'boards: summary fields only (no scene)');
select is((select b->>'pageId' from public.test_results, jsonb_array_elements(result->'boards') b where label = 'topic' and b->>'title' = 'Shared board'),
  'b0000000-0000-0000-0000-0000000000a1', 'board on a link page keeps its pageId');
select ok((select (b ? 'pageId') and b->'pageId' = 'null'::jsonb from public.test_results, jsonb_array_elements(result->'boards') b where label = 'topic' and b->>'title' = 'Board on private page'),
  'board on a private page: pageId is null');
select ok((select result::text not like '%PRIVATE-%' from public.test_results where label = 'topic'), 'topic bundle: no private marker anywhere');
select ok((select result::text not like '%Lone%' from public.test_results where label = 'topic'), 'topic bundle: no items from other topics');
select ok((select result::text not like '%anchor%' and result::text not like '%quote%' from public.test_results where label = 'topic'), 'topic bundle: no note anchor (on a link page)');

-- Single snippet
select is((select array_agg(k order by k) from public.test_results, jsonb_object_keys(result) k where label = 'snippet'),
  array['kind', 'snippet'], 'snippet token: exact keys');
select is((select result->>'kind' from public.test_results where label = 'snippet'), 'snippet', 'snippet token: kind snippet');
select is((select array_agg(k order by k) from public.test_results, jsonb_object_keys(result->'snippet') k where label = 'snippet'),
  array['code', 'description', 'language', 'tags', 'title', 'updatedAt'], 'snippet: display fields only (no topic)');
select ok((select result::text not like '%PRIVATE-%' from public.test_results where label = 'snippet'), 'link snippet in a private topic: opens by its own token, nothing private');

-- Single board
select is((select result->>'kind' from public.test_results where label = 'board'), 'whiteboard', 'board token: kind whiteboard');
select is((select array_agg(k order by k) from public.test_results, jsonb_object_keys(result->'board') k where label = 'board'),
  array['scene', 'title', 'updatedAt'], 'board: display fields only');
select is((select result->'board'->'scene'->>'marker' from public.test_results where label = 'board'), 'lone', 'board: scene returned');

-- Bad tokens
select is(public.get_shared(null), null, 'null token: null');
select is(public.get_shared(''), null, 'empty token: null');
select is(public.get_shared('not-a-token'), null, 'junk token: null, no error');
select is(public.get_shared('00000000-0000-0000-0000-000000000000'), null, 'unknown token: null');
select is(public.get_shared('a0000000-0000-0000-0000-00000000000a'), null, 'an item id is not a token');

-- get_shared_board
select is((select public.get_shared_board(token, 'e0000000-0000-0000-0000-0000000000a1')->>'title' from public.test_tokens where label = 'topic'),
  'Shared board', 'board in shared topic: returned');
select is((select array_agg(k order by k) from public.test_tokens, jsonb_object_keys(public.get_shared_board(token, 'e0000000-0000-0000-0000-0000000000a1')) k where label = 'topic'),
  array['scene', 'title', 'updatedAt'], 'board in shared topic: display fields only');
select is((select public.get_shared_board(token, 'e0000000-0000-0000-0000-0000000000a3') from public.test_tokens where label = 'topic'),
  null, 'private board in shared topic: null');
select is((select public.get_shared_board(token, 'e0000000-0000-0000-0000-0000000000c1') from public.test_tokens where label = 'topic'),
  null, 'board from another topic: null');
select is((select public.get_shared_board(token, 'e0000000-0000-0000-0000-0000000000c1') from public.test_tokens where label = 'board'),
  null, 'a board token is not a topic token');
select is(public.get_shared_board('junk', 'e0000000-0000-0000-0000-0000000000a1'), null, 'junk token: null');

-- ---------- Signed-in stranger sees the same as anon ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is(public.get_shared((select token from public.test_tokens where label = 'topic')),
  (select result from public.test_results where label = 'topic'), 'stranger: same topic bundle as anon');

-- ---------- Topic leaves link: its links die ----------
reset role;
update public.topics set visibility = 'private' where id = 'a0000000-0000-0000-0000-00000000000a';
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(public.get_shared((select token from public.test_tokens where label = 'topic')), null, 'topic made private: link dead');
select is((select public.get_shared_board(token, 'e0000000-0000-0000-0000-0000000000a1') from public.test_tokens where label = 'topic'),
  null, 'topic made private: board inside it dead');
select isnt(public.get_shared((select token from public.test_tokens where label = 'snippet')), null, 'other single links unaffected');

select * from finish();
rollback;
