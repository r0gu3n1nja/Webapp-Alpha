-- Share tokens are issued, cleared and rotated by the server; the client can't choose one.
begin;
select plan(20);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'owner@test.local', 'authenticated', 'authenticated');
insert into public.app_owner (owner_id) values ('11111111-1111-1111-1111-111111111111');

-- Scratch table for tokens seen during the test (rolled back with everything else).
create table public.test_tokens (label text primary key, token uuid);
grant all on public.test_tokens to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

-- Topics
insert into public.topics (id, name, color) values ('a0000000-0000-0000-0000-000000000001', 'Private topic', '#14B8A6');
select is((select share_token from public.topics where id = 'a0000000-0000-0000-0000-000000000001'), null, 'private insert: no token');

insert into public.topics (id, name, color, visibility, share_token)
values ('a0000000-0000-0000-0000-000000000002', 'Link topic', '#14B8A6', 'link', '99999999-9999-9999-9999-999999999999');
insert into public.test_tokens select 't1', share_token from public.topics where id = 'a0000000-0000-0000-0000-000000000002';
select isnt((select token from public.test_tokens where label = 't1'), null, 'link insert: token issued');
select isnt((select token from public.test_tokens where label = 't1'), '99999999-9999-9999-9999-999999999999'::uuid, 'link insert: client-supplied token ignored');

update public.topics set name = 'Link topic renamed' where id = 'a0000000-0000-0000-0000-000000000002';
select is((select share_token from public.topics where id = 'a0000000-0000-0000-0000-000000000002'),
  (select token from public.test_tokens where label = 't1'), 'edit while link: token kept');

update public.topics set share_token = (select token from public.test_tokens where label = 't1')
where id = 'a0000000-0000-0000-0000-000000000002';
select is((select share_token from public.topics where id = 'a0000000-0000-0000-0000-000000000002'),
  (select token from public.test_tokens where label = 't1'), 'writing back the same token: kept');

select throws_ok($$update public.topics set share_token = '99999999-9999-9999-9999-999999999999'
  where id = 'a0000000-0000-0000-0000-000000000002'$$, '23514', null, 'forging a token: rejected');

-- Rotate
update public.topics set share_token = null where id = 'a0000000-0000-0000-0000-000000000002';
insert into public.test_tokens select 't2', share_token from public.topics where id = 'a0000000-0000-0000-0000-000000000002';
select isnt((select token from public.test_tokens where label = 't2'), null, 'rotate: new token issued');
select isnt((select token from public.test_tokens where label = 't2'), (select token from public.test_tokens where label = 't1'), 'rotate: token changed');
select is(public.get_shared((select token::text from public.test_tokens where label = 't1')), null, 'rotate: old link is dead');
select isnt(public.get_shared((select token::text from public.test_tokens where label = 't2')), null, 'rotate: new link works');

-- Leave and re-enter link
update public.topics set visibility = 'private' where id = 'a0000000-0000-0000-0000-000000000002';
select is((select share_token from public.topics where id = 'a0000000-0000-0000-0000-000000000002'), null, 'leave link: token cleared');
select is(public.get_shared((select token::text from public.test_tokens where label = 't2')), null, 'leave link: old link is dead');

update public.topics set visibility = 'link' where id = 'a0000000-0000-0000-0000-000000000002';
select isnt((select share_token from public.topics where id = 'a0000000-0000-0000-0000-000000000002'), null, 're-enter link: token issued');
select ok((select share_token from public.topics where id = 'a0000000-0000-0000-0000-000000000002')
  not in (select token from public.test_tokens), 're-enter link: fresh token, old links stay dead');

-- Snippets and whiteboards use the same trigger.
insert into public.snippets (id, title, visibility) values ('d0000000-0000-0000-0000-000000000001', 'Snippet', 'link');
select isnt((select share_token from public.snippets where id = 'd0000000-0000-0000-0000-000000000001'), null, 'snippet link insert: token issued');
update public.snippets set visibility = 'private' where id = 'd0000000-0000-0000-0000-000000000001';
select is((select share_token from public.snippets where id = 'd0000000-0000-0000-0000-000000000001'), null, 'snippet leave link: token cleared');

insert into public.whiteboards (id, title, visibility) values ('e0000000-0000-0000-0000-000000000001', 'Board', 'link');
insert into public.test_tokens select 'w1', share_token from public.whiteboards where id = 'e0000000-0000-0000-0000-000000000001';
select isnt((select token from public.test_tokens where label = 'w1'), null, 'board link insert: token issued');
update public.whiteboards set share_token = null where id = 'e0000000-0000-0000-0000-000000000001';
select isnt((select share_token from public.whiteboards where id = 'e0000000-0000-0000-0000-000000000001'),
  (select token from public.test_tokens where label = 'w1'), 'board rotate: token changed');
update public.whiteboards set visibility = 'private' where id = 'e0000000-0000-0000-0000-000000000001';
select is((select share_token from public.whiteboards where id = 'e0000000-0000-0000-0000-000000000001'), null, 'board leave link: token cleared');

-- Pages have no token column at all.
select hasnt_column('public', 'pages', 'share_token', 'pages have no share_token');

select * from finish();
rollback;
