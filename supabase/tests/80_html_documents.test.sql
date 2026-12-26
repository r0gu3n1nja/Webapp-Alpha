-- v2 step 3: HTML documents: pages.format and pages.cover, page_html, save_html_page, the search_doc
-- limit, and HTML pages left out of everything shared.
begin;
select plan(61);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'owner@test.local', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'stranger@test.local', 'authenticated', 'authenticated');
insert into public.app_owner (owner_id) values ('11111111-1111-1111-1111-111111111111');

create temp table big (words text);
create temp table tokens (name text, token text);
create temp table shared (name text, body jsonb);
grant select, insert on big, tokens, shared to anon, authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into public.topics (id, name, color) values
  ('a0000000-0000-0000-0000-000000000001', 'Topic', '#14B8A6'),
  ('a0000000-0000-0000-0000-000000000002', 'Other', '#14B8A6');

-- ---------- Old clients: the new columns are never sent ----------
select lives_ok($$insert into public.pages (id, topic_id, title, content_md)
  values ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Old', 'text')$$, 'insert without the new columns');
select lives_ok($$insert into public.pages (id, topic_id, title, content_md)
  values ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Old 2', 'text 2')
  on conflict (id) do update set title = excluded.title, content_md = excluded.content_md$$, 'upsert without the new columns');
select lives_ok($$update public.pages set content_md = 'text 3' where id = 'b0000000-0000-0000-0000-000000000001'$$, 'update without the new columns');
select is((select row(title, content_md, format, cover)::text from public.pages where id = 'b0000000-0000-0000-0000-000000000001'),
  row('Old 2', 'text 3', 'markdown', null)::text, 'an old-style page is Markdown without a cover');

-- ---------- Allowed values ----------
select throws_ok($$update public.pages set format = 'pdf' where id = 'b0000000-0000-0000-0000-000000000001'$$, '23514', null, 'unknown format refused');
select throws_ok($$update public.pages set format = null where id = 'b0000000-0000-0000-0000-000000000001'$$, '23502', null, 'format is required');
select throws_ok(format('update public.pages set cover = %L where id = %L', c, 'b0000000-0000-0000-0000-000000000001'), '23514', null, format('cover %L refused', c))
from unnest(array['flow-7', 'other-1', 'flow-1x', '']) as c;
select lives_ok($$update public.pages set cover = 'queue-6' where id = 'b0000000-0000-0000-0000-000000000001'$$, 'a known cover is accepted');

-- ---------- Create ----------
select is(
  (select row(p.id, p.topic_id, p.owner_id, p.title, p.content_md, p.sort_order, p.visibility, p.format, p.cover, p.created_at, p.updated_at)::text
   from public.save_html_page('{"id":"b0000000-0000-0000-0000-000000000002","topic_id":"a0000000-0000-0000-0000-000000000001",
     "title":"Doc","content_md":"doc text","sort_order":4,"visibility":"link","cover":"flow-1",
     "owner_id":"22222222-2222-2222-2222-222222222222","format":"markdown",
     "created_at":"2026-01-02T03:04:05Z","updated_at":"2026-02-03T04:05:06Z"}', '<p>doc</p>', false) as p),
  row('b0000000-0000-0000-0000-000000000002'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid,
    'Doc', 'doc text', 4, 'link', 'html', 'flow-1', '2026-01-02T03:04:05Z'::timestamptz, '2026-02-03T04:05:06Z'::timestamptz)::text,
  'create returns the saved page: always HTML, always the caller''s own'
);
select is((select title from public.pages where id = 'b0000000-0000-0000-0000-000000000002'), 'Doc', 'create wrote the page');
select is((select row(owner_id, source)::text from public.page_html where page_id = 'b0000000-0000-0000-0000-000000000002'),
  row('11111111-1111-1111-1111-111111111111'::uuid, '<p>doc</p>')::text, 'create wrote the source');
select is(
  (select row(p.visibility, p.sort_order, p.cover, p.created_at = now(), p.updated_at = now())::text
   from public.save_html_page('{"id":"b0000000-0000-0000-0000-000000000003","topic_id":"a0000000-0000-0000-0000-000000000002","title":"Short","content_md":"x"}', '<p>short</p>', false) as p),
  row('private', 0, null, true, true)::text, 'create: missing fields use the table defaults'
);

-- An id that exists (backup import): nothing changes.
select ok(public.save_html_page('{"id":"b0000000-0000-0000-0000-000000000002","topic_id":"a0000000-0000-0000-0000-000000000002","title":"New","content_md":"new"}', '<p>new</p>', false) is null,
  'create with the id of an HTML page returns null');
select ok(public.save_html_page('{"id":"b0000000-0000-0000-0000-000000000001","topic_id":"a0000000-0000-0000-0000-000000000001","title":"New","content_md":"new"}', '<p>new</p>', false) is null,
  'create with the id of a Markdown page returns null');
select is(
  (select row(p.topic_id, p.title, p.content_md, h.source)::text from public.pages p join public.page_html h on h.page_id = p.id
   where p.id = 'b0000000-0000-0000-0000-000000000002'),
  row('a0000000-0000-0000-0000-000000000001'::uuid, 'Doc', 'doc text', '<p>doc</p>')::text, 'the existing HTML page is unchanged');
select is((select row(title, content_md, format)::text from public.pages where id = 'b0000000-0000-0000-0000-000000000001'),
  row('Old 2', 'text 3', 'markdown')::text, 'the existing Markdown page is unchanged');
select is((select count(*)::int from public.page_html where page_id = 'b0000000-0000-0000-0000-000000000001'), 0, 'and got no source');

-- Both rows or none.
select throws_ok($$select public.save_html_page('{"id":"b0000000-0000-0000-0000-000000000004","topic_id":"a0000000-0000-0000-0000-000000000001","title":"Big","content_md":"x"}', repeat('x', 5242881), false)$$,
  '23514', null, 'create: a source over 5 MB is refused');
select is((select count(*)::int from public.pages where id = 'b0000000-0000-0000-0000-000000000004'), 0, 'create: the refused source left no page');
select throws_ok($$select public.save_html_page('{"id":"b0000000-0000-0000-0000-000000000004","topic_id":"a0000000-0000-0000-0000-000000000001","title":"Accents","content_md":"x"}', repeat('é', 2621441), false)$$,
  '23514', null, 'the 5 MB limit counts bytes, not characters');

-- ---------- Replace ----------
select throws_ok($$select public.save_html_page('{"id":"b0000000-0000-0000-0000-000000000002","content_md":"lost"}', repeat('x', 5242881), true)$$,
  '23514', null, 'replace: a source over 5 MB is refused');
select is(
  (select row(p.content_md, h.source)::text from public.pages p join public.page_html h on h.page_id = p.id where p.id = 'b0000000-0000-0000-0000-000000000002'),
  row('doc text', '<p>doc</p>')::text, 'a failed replace leaves text and source unchanged');
select is(
  (select row(p.id, p.content_md)::text
   from public.save_html_page('{"id":"b0000000-0000-0000-0000-000000000002","topic_id":"a0000000-0000-0000-0000-000000000002","title":"No","content_md":"text two","cover":"map-2","visibility":"private","sort_order":9}', '<p>two</p>', true) as p),
  row('b0000000-0000-0000-0000-000000000002'::uuid, 'text two')::text, 'replace returns the saved page');
select is(
  (select row(p.content_md, h.source)::text from public.pages p join public.page_html h on h.page_id = p.id where p.id = 'b0000000-0000-0000-0000-000000000002'),
  row('text two', '<p>two</p>')::text, 'replace changed text and source');
select is((select row(topic_id, title, cover, visibility, sort_order)::text from public.pages where id = 'b0000000-0000-0000-0000-000000000002'),
  row('a0000000-0000-0000-0000-000000000001'::uuid, 'Doc', 'flow-1', 'link', 4)::text, 'replace kept topic, title, cover, visibility and order');
select throws_ok($$select public.save_html_page('{"id":"b0000000-0000-0000-0000-000000000001","content_md":"x"}', 'x', true)$$,
  'P0002', 'There is no HTML document with this id', 'replace on a Markdown page fails');
select throws_ok($$select public.save_html_page('{"id":"b0000000-0000-0000-0000-0000000000ff","content_md":"x"}', 'x', true)$$,
  'P0002', 'There is no HTML document with this id', 'replace on an unknown id fails');
select is((select content_md from public.pages where id = 'b0000000-0000-0000-0000-000000000001'), 'text 3', 'the Markdown page kept its text');

select throws_ok($$insert into public.page_html (page_id, source) values ('b0000000-0000-0000-0000-000000000001', 'x')$$,
  '42501', null, 'a Markdown page can''t get a source directly');

-- ---------- Anonymous ----------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select * from public.page_html$$, '42501', null, 'anon: no select');
select throws_ok($$insert into public.page_html (page_id, source) values ('b0000000-0000-0000-0000-000000000002', 'x')$$, '42501', null, 'anon: no insert');
select throws_ok($$update public.page_html set source = 'x'$$, '42501', null, 'anon: no update');
select throws_ok($$delete from public.page_html$$, '42501', null, 'anon: no delete');
select throws_ok($$select public.save_html_page('{}', 'x', false)$$, '42501', 'permission denied for function save_html_page', 'anon: no create');
select throws_ok($$select public.save_html_page('{}', 'x', true)$$, '42501', 'permission denied for function save_html_page', 'anon: no replace');

-- ---------- Signed-in stranger ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is((select count(*)::int from public.page_html), 0, 'stranger: sees no source');
select throws_ok($$insert into public.page_html (page_id, source) values ('b0000000-0000-0000-0000-000000000002', 'x')$$, '42501', null, 'stranger: no insert');
select is_empty($$update public.page_html set source = 'hacked' returning 1$$, 'stranger: update matches nothing');
select is_empty($$delete from public.page_html returning 1$$, 'stranger: delete matches nothing');
select throws_ok($$select public.save_html_page('{"id":"b0000000-0000-0000-0000-0000000000fe","topic_id":"a0000000-0000-0000-0000-000000000001","title":"x","content_md":"x"}', 'x', false)$$,
  '42501', null, 'stranger: no create');
select throws_ok($$select public.save_html_page('{"id":"b0000000-0000-0000-0000-000000000002","content_md":"hacked"}', 'hacked', true)$$,
  'P0002', null, 'stranger: no replace of the Owner''s page');

-- ---------- Owner: deletes ----------
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select is((select array_agg(source order by source) from public.page_html), array['<p>short</p>', '<p>two</p>'], 'the stranger changed nothing');
delete from public.pages where id = 'b0000000-0000-0000-0000-000000000002';
select is((select array_agg(source) from public.page_html), array['<p>short</p>'], 'deleting a page deletes its source');
delete from public.topics where id = 'a0000000-0000-0000-0000-000000000002';
select is((select count(*)::int from public.page_html), 0, 'deleting a topic deletes its pages'' sources');

-- ---------- Large files ----------
-- Different words of 5 characters, cut at 200,000 characters.
insert into big select left('earlyword ' || string_agg(to_hex(65536 + g), ' ' order by g), 200000) from generate_series(1, 40000) as g;
select is((select length(words) from big), 200000, 'the large document has 200,000 characters of search text');
select lives_ok($$select public.save_html_page(jsonb_build_object('id', 'b0000000-0000-0000-0000-000000000005',
  'topic_id', 'a0000000-0000-0000-0000-000000000001', 'title', 'Large', 'content_md', (select words from big)), repeat('<p>12</p>', 544000), false)$$,
  'a 4.9 MB file with 200,000 characters of different words saves');
select is((select octet_length(source) from public.page_html where page_id = 'b0000000-0000-0000-0000-000000000005'), 4896000, 'the whole file is stored');
select is((select array_agg(id) from public.search_workspace('earlyword')), array['b0000000-0000-0000-0000-000000000005'::uuid], 'search finds an early word of it');
select throws_ok($$select to_tsvector('simple', string_agg(to_hex(1048576 + g), ' ')) from generate_series(1, 150000) as g$$,
  '54000', null, 'control: 1 MB of different words is too much for one tsvector');
select lives_ok($$insert into public.pages (id, topic_id, title, content_md)
  select 'b0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000001', 'Large Markdown',
    'firstword ' || string_agg(to_hex(1048576 + g), ' ') from generate_series(1, 150000) as g$$, 'a 1 MB Markdown page of different words saves');
select is((select array_agg(id) from public.search_workspace('firstword')), array['b0000000-0000-0000-0000-000000000006'::uuid], 'and search finds an early word of it');

-- ---------- Sharing ----------
reset role;
insert into public.topics (id, owner_id, name, color, visibility) values
  ('a0000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Link topic', '#14B8A6', 'link'),
  ('a0000000-0000-0000-0000-000000000004', '11111111-1111-1111-1111-111111111111', 'Markdown only', '#14B8A6', 'link');
insert into public.pages (id, owner_id, topic_id, title, content_md, visibility, format) values
  ('b0000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000003', 'HIDDEN-title',
   'HIDDEN-text media:00000000-0000-4000-8000-000000000001.webp', 'link', 'html'),
  ('b0000000-0000-0000-0000-0000000000a2', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000003', 'Shared page',
   'See [HIDDEN-link](/topics/a0000000-0000-0000-0000-000000000003/b0000000-0000-0000-0000-0000000000a1) ![a](media:00000000-0000-4000-8000-000000000002.webp)', 'link', 'markdown'),
  ('b0000000-0000-0000-0000-0000000000a3', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000004', 'Plain', 'plain text', 'link', 'markdown');
insert into public.page_html (page_id, owner_id, source) values
  ('b0000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'HIDDEN-source');
insert into public.whiteboards (id, owner_id, title, topic_id, page_id, visibility) values
  ('e0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Board', 'a0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-0000000000a1', 'link'),
  ('e0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Plain board', 'a0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-0000000000a3', 'link');
insert into storage.objects (bucket_id, name, owner_id, metadata) values
  ('media', '00000000-0000-4000-8000-000000000001.webp', '11111111-1111-1111-1111-111111111111', '{"size": 1}'),
  ('media', '00000000-0000-4000-8000-000000000002.webp', '11111111-1111-1111-1111-111111111111', '{"size": 1}');
insert into tokens select name, share_token::text as token from public.topics where visibility = 'link';

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
insert into shared select name, public.get_shared(token) as body from tokens;
select is((select jsonb_path_query_array(body, '$.pages[*].title') from shared where name = 'Link topic'), '["Shared page"]'::jsonb, 'get_shared: only the Markdown page is listed');
select ok((select strpos(body::text, 'b0000000-0000-0000-0000-0000000000a1') = 0 from shared where name = 'Link topic'), 'get_shared: no id of the HTML page');
select ok((select strpos(body::text, 'HIDDEN') = 0 from shared where name = 'Link topic'), 'get_shared: no title, search text, source or link text of the HTML page');
select is((select body->'pages'->0->>'contentMd' from shared where name = 'Link topic'),
  'See [Unavailable item](/topics/unavailable/unavailable) ![a](media:00000000-0000-4000-8000-000000000002.webp)', 'get_shared: a link to the HTML page is unavailable');
select is((select body->'boards'->0->'pageId' from shared where name = 'Link topic'), 'null'::jsonb, 'get_shared: the board shows without its HTML page');
select is((select row(body->'pages'->0->>'contentMd', body->'boards'->0->>'pageId')::text from shared where name = 'Markdown only'),
  row('plain text', 'b0000000-0000-0000-0000-0000000000a3')::text, 'get_shared: a topic without HTML pages is unaffected');
select is((select array_agg(name) from storage.objects), array['00000000-0000-4000-8000-000000000002.webp'],
  'media named only by an HTML page is not shared; the Markdown page''s image is');

select * from finish();
rollback;
