-- PR 8: Owner-only search_workspace (full-text prefix search, then partial substring matches)
-- and database_size.
begin;
select plan(30);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'owner@test.local', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'stranger@test.local', 'authenticated', 'authenticated');
insert into public.app_owner (owner_id) values ('11111111-1111-1111-1111-111111111111');

insert into public.topics (id, owner_id, name, description, color, visibility) values
  ('a0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Splunk', 'Searching zebrafish logs', '#14B8A6', 'link'),
  ('a0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Private topic', '', '#14B8A6', 'private');
insert into public.pages (id, owner_id, topic_id, title, content_md, visibility) values
  ('b0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000001',
   'Search basics', E'Set the sourcetype first.\n\nThen run `| tstats count` on index=main.', 'link'),
  ('b0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000002',
   'Zebrafish guide', 'Linked page in a private topic. See [the topic](/topics/a0000000-0000-0000-0000-000000000001).', 'link'),
  ('b0000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000001',
   'Percent', 'Disk at 100% and a my_var name.', 'private');
insert into public.notes (id, owner_id, title, content_md, tags, topic_id) values
  ('c0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Reading list',
   'Nothing special here.', '{quokka}', 'a0000000-0000-0000-0000-000000000001');
insert into public.snippets (id, owner_id, title, language, code, description, visibility) values
  ('d0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Count events', 'spl',
   '| tstats count where index=narwhal by host', 'Fast counts.', 'private');
insert into public.whiteboards (id, owner_id, title, scene, topic_id, visibility) values
  ('e0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Architecture',
   '{"elements":[{"type":"rectangle","id":"r"},{"type":"text","id":"t","text":"Heavy forwarder axolotl"}]}',
   'a0000000-0000-0000-0000-000000000001', 'private');

-- ---------- Anonymous ----------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select * from public.search_workspace('splunk')$$, '42501', null, 'anon cannot run search_workspace');
select throws_ok($$select public.database_size()$$, '42501', null, 'anon cannot run database_size');
select throws_ok($$select private.search_words('x')$$, '42501', null, 'anon cannot run the search helpers');

-- ---------- Signed-in stranger ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is((select count(*)::int from public.search_workspace('splunk')), 0, 'stranger: search finds nothing');
select is((select count(*)::int from public.search_workspace('type')), 0, 'stranger: no partial matches either');
select is(public.database_size(), null, 'stranger: database_size is null');

-- ---------- Owner ----------
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select ok(public.database_size() > 0, 'Owner: database_size is a positive byte count');

select is(
  (select array_agg(format('%s:%s', kind, partial) order by kind) from public.search_workspace('zebrafish')),
  array['page:f', 'topic:f'],
  'full-text: finds a topic by description and a page by title'
);
select is(
  (select array_agg(format('%s:%s', id, partial) order by id) from public.search_workspace('sourcet')),
  array['b0000000-0000-0000-0000-000000000001:f'],
  'every word matches as a prefix (sourcet finds sourcetype)'
);
select is(
  (select row(kind, partial)::text from public.search_workspace('type')),
  row('page', true)::text,
  'partial: type finds sourcetype as a partial match'
);
select ok(
  (select excerpt from public.search_workspace('type')) like '%source' || chr(2) || 'type' || chr(3) || ' first%',
  'partial excerpt marks the matched substring'
);
select ok(
  (select excerpt from public.search_workspace('sourcetype')) like '%' || chr(2) || 'sourcetype' || chr(3) || '%',
  'full-text excerpt marks the matched word'
);
select is(
  (select array_agg(kind order by kind) from public.search_workspace('tstats count')),
  array['page', 'snippet'],
  'all words must match (page content and snippet code)'
);
select is((select count(*)::int from public.search_workspace('tstats zebrafish')), 0, 'no row holds both words: no full-text match');
select is(
  (select row(kind, title, topic_name)::text from public.search_workspace('axolotl')),
  row('whiteboard', 'Architecture', 'Splunk')::text,
  'board text is searched; topic name comes along'
);
select is(
  (select row(kind, language)::text from public.search_workspace('narwhal')),
  row('snippet', 'spl')::text,
  'snippet code is searched; language comes along'
);
select is(
  (select row(kind, topic_name, visibility)::text from public.search_workspace('quokka')),
  row('note', 'Splunk', null)::text,
  'note tags are searched; notes carry no visibility'
);
select is(
  (select visibility from public.search_workspace('zebrafish') where kind = 'page'),
  'private',
  'a link page in a private topic reports its effective visibility (private)'
);
select is(
  (select array_agg(kind order by r) from (
     select kind, row_number() over () as r from public.search_workspace('zebrafish')) s),
  array['page', 'topic'],
  'a title match (page) ranks above a description match (topic)'
);
select is(
  (select array_agg(format('%s:%s', id, partial) order by id) from public.search_workspace('topics')),
  array['b0000000-0000-0000-0000-000000000002:t'],
  'link destinations are not indexed (only a partial substring match)'
);
select is(
  (select array_agg(id::text) from public.search_workspace('100%')),
  array['b0000000-0000-0000-0000-000000000003'],
  'a % in the query is literal, not a wildcard'
);
select is(
  (select array_agg(id::text) from public.search_workspace('y_v')),
  array['b0000000-0000-0000-0000-000000000003'],
  'an _ in the query is literal, not a wildcard'
);
select is((select count(*)::int from public.search_workspace('k%t')), 0, 'k%t matches nothing (% is not a wildcard)');
select is((select count(*)::int from public.search_workspace('k_a')), 0, 'k_a matches nothing although "Disk at" exists (_ is not a wildcard)');
select lives_ok($$select * from public.search_workspace($q$it's (a | b) & !c:* \ ''$q$)$$, 'quotes and tsquery operators are harmless');
select is((select count(*)::int from public.search_workspace('   ')), 0, 'a blank query returns nothing');
select is((select count(*)::int from public.search_workspace('!!!')), 0, 'a query with no words returns nothing');

-- Enough full-text hits: no partial matches are added.
insert into public.pages (owner_id, topic_id, title, content_md)
select '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000001', 'Typewriter ' || i, 'type ' || i
from generate_series(1, 60) as i;
select is((select count(*)::int from public.search_workspace('type')), 50, 'at most 50 results');
select is((select count(*)::int from public.search_workspace('type') where partial), 0, 'no partial matches once 5 or more full-text matches exist');
update public.pages set content_md = 'nothing', title = 'Other' where title like 'Typewriter %' and title <> 'Typewriter 1';
select is(
  (select array_agg(format('%s:%s', title, partial) order by partial, title) from public.search_workspace('type')),
  array['Typewriter 1:f', 'Search basics:t'],
  'fewer than 5 full-text matches: partial matches follow, lower'
);

select * from finish();
rollback;
