-- S1: get_shared rewrites internal links so the payload carries only what the share page shows.
-- Generated from src/data/shareSanitize.fixture.ts (same test cases and expected text as the TS
-- tests, so SQL and TS are held to one result). Every link text and link title carries "PRIVATE-".
begin;
select plan(15);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'owner@test.local', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'stranger@test.local', 'authenticated', 'authenticated');
insert into public.app_owner (owner_id) values ('11111111-1111-1111-1111-111111111111');

insert into public.topics (id, owner_id, name, color, visibility) values
  ('5a000000-0000-4000-8000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Shared topic', '#14B8A6', 'link'),
  ('5a000000-0000-4000-8000-00000000000b', '11111111-1111-1111-1111-111111111111', 'Other topic', '#14B8A6', 'link');
insert into public.pages (id, owner_id, topic_id, title, content_md, sort_order, visibility) values
  ('5b000000-0000-4000-8000-0000000000a1', '11111111-1111-1111-1111-111111111111', '5a000000-0000-4000-8000-00000000000a', 'Kept page', $md$Plain text stays. - [ ] a task stays. [External docs](https://example.com/docs "Docs") stay.

[PRIVATE-1 private page](/topics/5a000000-0000-4000-8000-00000000000a/5b000000-0000-4000-8000-0000000000a2)

[PRIVATE-2 note](/notes/5c000000-0000-4000-8000-0000000000a1 "PRIVATE-2 title")

[PRIVATE-3 private snippet](</snippets/5d000000-0000-4000-8000-0000000000a2>)

[PRIVATE-4 [nested] \] escaped](/boards/5e000000-0000-4000-8000-0000000000a2 'PRIVATE-4 title')

[PRIVATE-5 page of another topic](/topics/5a000000-0000-4000-8000-00000000000b/5b000000-0000-4000-8000-0000000000b1)

[PRIVATE-6 snippet of another topic](/snippets/5d000000-0000-4000-8000-0000000000b1 (PRIVATE-6 title))

[PRIVATE-7 the topic itself](/topics/5a000000-0000-4000-8000-00000000000a) and [PRIVATE-7b another topic](/topics/5a000000-0000-4000-8000-00000000000b)

[PRIVATE-8 kept page](/topics/5a000000-0000-4000-8000-00000000000a/5b000000-0000-4000-8000-0000000000a1#part "PRIVATE-8 title")

[PRIVATE-9 kept snippet](/snippets/5d000000-0000-4000-8000-0000000000a1) and [PRIVATE-10 kept board](/boards/5e000000-0000-4000-8000-0000000000a1?x=1)

Full [PRIVATE-11 text][PRIVATE-r1], collapsed [PRIVATE-r2][], shortcut [PRIVATE-r3].

[PRIVATE-r1]: /notes/5c000000-0000-4000-8000-0000000000a1 "PRIVATE-r1 title"
[private-R2]: </topics/5a000000-0000-4000-8000-00000000000a/5b000000-0000-4000-8000-0000000000a2>
[PRIVATE-r3]: /snippets/5d000000-0000-4000-8000-0000000000a1
[docs]: https://example.com/more

[snippet](/snippets/5d000000-0000-4000-8000-0000000000a2 "embed")

[snippet](/snippets/5d000000-0000-4000-8000-0000000000a1 "embed")

[whiteboard](/boards/5e000000-0000-4000-8000-0000000000a2 "link")

[whiteboard](/boards/5e000000-0000-4000-8000-0000000000a1 "embed")

[snippet](/snippets/5d000000-0000-4000-8000-0000000000b1 "embed")$md$, 0, 'link'),
  ('5b000000-0000-4000-8000-0000000000a3', '11111111-1111-1111-1111-111111111111', '5a000000-0000-4000-8000-00000000000a', 'Fail page', $md$Intro [PRIVATE-deep [one [two]]](/notes/5c000000-0000-4000-8000-0000000000a1) end$md$, 1, 'link'),
  ('5b000000-0000-4000-8000-0000000000a4', '11111111-1111-1111-1111-111111111111', '5a000000-0000-4000-8000-00000000000a', 'Plain page', $md$# Plain

- [x] done

[External](https://example.com "t") and [ref][docs]

[docs]: https://example.com$md$, 2, 'link'),
  ('5b000000-0000-4000-8000-0000000000a5', '11111111-1111-1111-1111-111111111111', '5a000000-0000-4000-8000-00000000000a', 'Reference page', $md$Full [PRIVATE-t1][PRIVATE-L1], collapsed [PRIVATE-L2][], shortcut [PRIVATE-L3], kept [PRIVATE-t4][PRIVATE-L4].
Case and spacing [private-l1], [PRIVATE-t5][ private-L2 ], multi-line [PRIVATE-a
b][PRIVATE-L3], kept shortcut [PRIVATE-L4].

[PRIVATE-L1]: /notes/5c000000-0000-4000-8000-0000000000a1
[PRIVATE-L2]: </topics/5a000000-0000-4000-8000-00000000000a/5b000000-0000-4000-8000-0000000000a2> "PRIVATE-title"
  [PRIVATE-L3]: /boards/5e000000-0000-4000-8000-0000000000a2 'PRIVATE-title'
[PRIVATE-L4]: /snippets/5d000000-0000-4000-8000-0000000000a1$md$, 3, 'link'),
  ('5b000000-0000-4000-8000-0000000000a2', '11111111-1111-1111-1111-111111111111', '5a000000-0000-4000-8000-00000000000a', 'PRIVATE-page', '', 4, 'private'),
  ('5b000000-0000-4000-8000-0000000000b1', '11111111-1111-1111-1111-111111111111', '5a000000-0000-4000-8000-00000000000b', 'Other page', '', 0, 'link');
insert into public.notes (id, owner_id, title, content_md) values
  ('5c000000-0000-4000-8000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'PRIVATE-note', '');
insert into public.snippets (id, owner_id, title, code, description, topic_id, visibility) values
  ('5d000000-0000-4000-8000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'Kept snippet', 'echo', $md$Plain text stays. - [ ] a task stays. [External docs](https://example.com/docs "Docs") stay.

[PRIVATE-1 private page](/topics/5a000000-0000-4000-8000-00000000000a/5b000000-0000-4000-8000-0000000000a2)

[PRIVATE-2 note](/notes/5c000000-0000-4000-8000-0000000000a1 "PRIVATE-2 title")

[PRIVATE-3 private snippet](</snippets/5d000000-0000-4000-8000-0000000000a2>)

[PRIVATE-4 [nested] \] escaped](/boards/5e000000-0000-4000-8000-0000000000a2 'PRIVATE-4 title')

[PRIVATE-5 page of another topic](/topics/5a000000-0000-4000-8000-00000000000b/5b000000-0000-4000-8000-0000000000b1)

[PRIVATE-6 snippet of another topic](/snippets/5d000000-0000-4000-8000-0000000000b1 (PRIVATE-6 title))

[PRIVATE-7 the topic itself](/topics/5a000000-0000-4000-8000-00000000000a) and [PRIVATE-7b another topic](/topics/5a000000-0000-4000-8000-00000000000b)

[PRIVATE-8 kept page](/topics/5a000000-0000-4000-8000-00000000000a/5b000000-0000-4000-8000-0000000000a1#part "PRIVATE-8 title")

[PRIVATE-9 kept snippet](/snippets/5d000000-0000-4000-8000-0000000000a1) and [PRIVATE-10 kept board](/boards/5e000000-0000-4000-8000-0000000000a1?x=1)

Full [PRIVATE-11 text][PRIVATE-r1], collapsed [PRIVATE-r2][], shortcut [PRIVATE-r3].

[PRIVATE-r1]: /notes/5c000000-0000-4000-8000-0000000000a1 "PRIVATE-r1 title"
[private-R2]: </topics/5a000000-0000-4000-8000-00000000000a/5b000000-0000-4000-8000-0000000000a2>
[PRIVATE-r3]: /snippets/5d000000-0000-4000-8000-0000000000a1
[docs]: https://example.com/more

[snippet](/snippets/5d000000-0000-4000-8000-0000000000a2 "embed")

[snippet](/snippets/5d000000-0000-4000-8000-0000000000a1 "embed")

[whiteboard](/boards/5e000000-0000-4000-8000-0000000000a2 "link")

[whiteboard](/boards/5e000000-0000-4000-8000-0000000000a1 "embed")

[snippet](/snippets/5d000000-0000-4000-8000-0000000000b1 "embed")$md$, '5a000000-0000-4000-8000-00000000000a', 'link'),
  ('5d000000-0000-4000-8000-0000000000a2', '11111111-1111-1111-1111-111111111111', 'PRIVATE-snippet', '', '', '5a000000-0000-4000-8000-00000000000a', 'private'),
  ('5d000000-0000-4000-8000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'Other snippet', '', '', '5a000000-0000-4000-8000-00000000000b', 'link');
insert into public.whiteboards (id, owner_id, title, topic_id, visibility) values
  ('5e000000-0000-4000-8000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'Kept board', '5a000000-0000-4000-8000-00000000000a', 'link'),
  ('5e000000-0000-4000-8000-0000000000a2', '11111111-1111-1111-1111-111111111111', 'PRIVATE-board', '5a000000-0000-4000-8000-00000000000a', 'private');

create table public.test_tokens (label text primary key, token text);
insert into public.test_tokens values
  ('topic', (select share_token::text from public.topics where id = '5a000000-0000-4000-8000-00000000000a')),
  ('snippet', (select share_token::text from public.snippets where id = '5d000000-0000-4000-8000-0000000000a1'));
create table public.test_results (label text primary key, result jsonb);
grant all on public.test_tokens, public.test_results to anon, authenticated;

-- ---------- Anonymous ----------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
insert into public.test_results values
  ('topic', public.get_shared((select token from public.test_tokens where label = 'topic'))),
  ('snippet', public.get_shared((select token from public.test_tokens where label = 'snippet')));

select is((select result->'pages'->0->>'contentMd' from public.test_results where label = 'topic'),
  $md$Plain text stays. - [ ] a task stays. [External docs](https://example.com/docs "Docs") stay.

[Unavailable item](/topics/unavailable/unavailable)

[Unavailable item](/notes/unavailable)

[Unavailable item](/snippets/unavailable)

[Unavailable item](/boards/unavailable)

[Unavailable item](/topics/unavailable/unavailable)

[Unavailable item](/snippets/unavailable)

[Unavailable item](/topics/unavailable) and [Unavailable item](/topics/unavailable)

[link](/topics/shared/5b000000-0000-4000-8000-0000000000a1)

[link](/snippets/5d000000-0000-4000-8000-0000000000a1) and [link](/boards/5e000000-0000-4000-8000-0000000000a1)

Full [Unavailable item](/notes/unavailable), collapsed [Unavailable item](/topics/unavailable/unavailable), shortcut [link](/snippets/5d000000-0000-4000-8000-0000000000a1).




[docs]: https://example.com/more

[snippet](/snippets/unavailable "embed")

[snippet](/snippets/5d000000-0000-4000-8000-0000000000a1 "embed")

[whiteboard](/boards/unavailable "link")

[whiteboard](/boards/5e000000-0000-4000-8000-0000000000a1 "embed")

[snippet](/snippets/unavailable "embed")$md$,
  'page Markdown: every internal link rewritten to what the share page shows');
select is((select result->'pages'->1->>'contentMd' from public.test_results where label = 'topic'),
  'This content can''t be shown.', 'page Markdown: a link the patterns cannot read fails closed');
select is((select result->'pages'->2->>'contentMd' from public.test_results where label = 'topic'),
  $md$# Plain

- [x] done

[External](https://example.com "t") and [ref][docs]

[docs]: https://example.com$md$, 'page Markdown without internal links is unchanged');
select is((select result->'pages'->3->>'contentMd' from public.test_results where label = 'topic'),
  $md$Full [Unavailable item](/notes/unavailable), collapsed [Unavailable item](/topics/unavailable/unavailable), shortcut [Unavailable item](/boards/unavailable), kept [link](/snippets/5d000000-0000-4000-8000-0000000000a1).
Case and spacing [Unavailable item](/notes/unavailable), [Unavailable item](/topics/unavailable/unavailable), multi-line [Unavailable item](/boards/unavailable), kept shortcut [link](/snippets/5d000000-0000-4000-8000-0000000000a1).




$md$,
  'page Markdown: every reference usage rewritten, no label or definition left');
select is((select result->'snippets'->0->>'description' from public.test_results where label = 'topic'),
  $md$Plain text stays. - [ ] a task stays. [External docs](https://example.com/docs "Docs") stay.

[Unavailable item](/topics/unavailable/unavailable)

[Unavailable item](/notes/unavailable)

[Unavailable item](/snippets/unavailable)

[Unavailable item](/boards/unavailable)

[Unavailable item](/topics/unavailable/unavailable)

[Unavailable item](/snippets/unavailable)

[Unavailable item](/topics/unavailable) and [Unavailable item](/topics/unavailable)

[link](/topics/shared/5b000000-0000-4000-8000-0000000000a1)

[link](/snippets/5d000000-0000-4000-8000-0000000000a1) and [link](/boards/5e000000-0000-4000-8000-0000000000a1)

Full [Unavailable item](/notes/unavailable), collapsed [Unavailable item](/topics/unavailable/unavailable), shortcut [link](/snippets/5d000000-0000-4000-8000-0000000000a1).




[docs]: https://example.com/more

[snippet](/snippets/unavailable "embed")

[snippet](/snippets/5d000000-0000-4000-8000-0000000000a1 "embed")

[whiteboard](/boards/unavailable "link")

[whiteboard](/boards/5e000000-0000-4000-8000-0000000000a1 "embed")

[snippet](/snippets/unavailable "embed")$md$, 'snippet description in the topic bundle: rewritten the same way');
select ok((select result::text not ilike '%PRIVATE-%' from public.test_results where label = 'topic'),
  'topic bundle: no PRIVATE- text anywhere in the JSON');
select ok((select not exists (select 1 from unnest(array['5a000000-0000-4000-8000-00000000000a', '5b000000-0000-4000-8000-0000000000a2', '5c000000-0000-4000-8000-0000000000a1', '5d000000-0000-4000-8000-0000000000a2', '5e000000-0000-4000-8000-0000000000a2', '5a000000-0000-4000-8000-00000000000b', '5b000000-0000-4000-8000-0000000000b1', '5d000000-0000-4000-8000-0000000000b1']) id where strpos(result::text, id) > 0)
  from public.test_results where label = 'topic'), 'topic bundle: no id of the topic or of a hidden item');
select ok((select result::text not ilike '%PRIVATE-%' from public.test_results where label = 'snippet'),
  'single snippet: no PRIVATE- text anywhere in the JSON');
select ok((select not exists (select 1 from unnest(array['5a000000-0000-4000-8000-00000000000a', '5b000000-0000-4000-8000-0000000000a1', '5b000000-0000-4000-8000-0000000000a2', '5c000000-0000-4000-8000-0000000000a1', '5d000000-0000-4000-8000-0000000000a1', '5d000000-0000-4000-8000-0000000000a2', '5e000000-0000-4000-8000-0000000000a1', '5e000000-0000-4000-8000-0000000000a2', '5a000000-0000-4000-8000-00000000000b', '5b000000-0000-4000-8000-0000000000b1', '5d000000-0000-4000-8000-0000000000b1']) id where strpos(result::text, id) > 0)
  and strpos(result::text, '[link]') = 0 from public.test_results where label = 'snippet'),
  'single snippet: nothing kept, no fixture id at all');

select throws_ok($$select public.share_sanitize_md('x', '{}', '{}', '{}')$$, '42501', null, 'anon cannot call share_sanitize_md');
select throws_ok($$select public.share_md_link('/notes/x', null, 'x', '{}', '{}', '{}')$$, '42501', null, 'anon cannot call share_md_link');
select throws_ok($$select public.share_md_item('/notes/x')$$, '42501', null, 'anon cannot call share_md_item');
select throws_ok($$select * from public.share_md_matches('x', 'x', '')$$, '42501', null, 'anon cannot call share_md_matches');

-- ---------- Signed-in stranger: the same payload ----------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"22222222-2222-2222-2222-222222222222"}', true);
select is(public.get_shared((select token from public.test_tokens where label = 'topic')),
  (select result from public.test_results where label = 'topic'), 'stranger gets the same sanitised topic bundle');
select throws_ok($$select public.share_sanitize_md('x', '{}', '{}', '{}')$$, '42501', null, 'stranger cannot call share_sanitize_md');

select * from finish();
rollback;
