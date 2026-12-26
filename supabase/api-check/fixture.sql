-- Fixture for api-check.mjs. LOCAL STACK ONLY (loaded with psql in CI); never a migration or seed.
-- Two password users (sign-ups are off, so they are created here), the app_owner row,
-- and data where every private item carries the marker "PRIVATE-".

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new, email_change_token_current
) values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated',
   'owner@test.local', extensions.crypt('local-only-owner-password', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated',
   'stranger@test.local', extensions.crypt('local-only-stranger-password', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '');

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at) values
  ('11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111',
   '{"sub":"11111111-1111-1111-1111-111111111111","email":"owner@test.local"}', 'email', now(), now(), now()),
  ('22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222',
   '{"sub":"22222222-2222-2222-2222-222222222222","email":"stranger@test.local"}', 'email', now(), now(), now());

insert into public.app_owner (owner_id) values ('11111111-1111-1111-1111-111111111111');

insert into public.topics (id, owner_id, name, color, visibility) values
  ('a0000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Shared topic', '#14B8A6', 'link'),
  ('a0000000-0000-0000-0000-00000000000b', '11111111-1111-1111-1111-111111111111', 'PRIVATE-topic', '#DC2626', 'private');
insert into public.pages (id, owner_id, topic_id, title, content_md, visibility) values
  ('b0000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Shared page',
   -- S1: link text and titles naming hidden items must not reach the response body.
   'Shared body [PRIVATE-page-link](/topics/a0000000-0000-0000-0000-00000000000a/b0000000-0000-0000-0000-0000000000a2 "PRIVATE-title") '
   '[PRIVATE-note-link](/notes/c0000000-0000-0000-0000-0000000000a1) [PRIVATE-topic-link](/topics/a0000000-0000-0000-0000-00000000000b) '
   '[PRIVATE-kept-text](/topics/a0000000-0000-0000-0000-00000000000a/b0000000-0000-0000-0000-0000000000a1)', 'link'),
  ('b0000000-0000-0000-0000-0000000000a2', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'PRIVATE-page', 'PRIVATE-body', 'private');
-- An HTML document set to link in the link topic: never in get_shared (v2 step 3).
insert into public.pages (id, owner_id, topic_id, title, content_md, visibility, format, cover) values
  ('b0000000-0000-0000-0000-0000000000a3', '11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'PRIVATE-html-page', 'PRIVATE-html-text', 'link', 'html', 'flow-1');
insert into public.page_html (page_id, owner_id, source) values
  ('b0000000-0000-0000-0000-0000000000a3', '11111111-1111-1111-1111-111111111111', '<p>PRIVATE-html-source</p>');
-- An inline note anchored on the shared page (PR 6d): never in get_shared.
insert into public.notes (id, owner_id, title, content_md, topic_id, page_id, anchor) values
  ('c0000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'PRIVATE-note', 'PRIVATE-note-body', 'a0000000-0000-0000-0000-00000000000a',
   'b0000000-0000-0000-0000-0000000000a1', '{"quote":"Shared body","prefix":"PRIVATE-anchor-prefix","suffix":""}');
insert into public.snippets (owner_id, title, code, description, topic_id, visibility) values
  ('11111111-1111-1111-1111-111111111111', 'Shared snippet', 'echo hi', 'See [PRIVATE-desc-link](/notes/c0000000-0000-0000-0000-0000000000a1)', 'a0000000-0000-0000-0000-00000000000a', 'link'),
  ('11111111-1111-1111-1111-111111111111', 'PRIVATE-snippet', 'PRIVATE-code', '', 'a0000000-0000-0000-0000-00000000000a', 'private');
insert into public.whiteboards (owner_id, title, topic_id, page_id, visibility) values
  ('11111111-1111-1111-1111-111111111111', 'Shared board', 'a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-0000000000a2', 'link'),
  ('11111111-1111-1111-1111-111111111111', 'PRIVATE-board', 'a0000000-0000-0000-0000-00000000000a', null, 'private');
insert into public.progress (user_id, page_id) values
  ('11111111-1111-1111-1111-111111111111', 'b0000000-0000-0000-0000-0000000000a1');
