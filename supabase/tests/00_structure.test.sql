-- Structure: RLS everywhere, explicit grants, narrow function access.
begin;
select plan(14);

select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  null,
  'every public table has RLS enabled'
);

select is(
  (select array_agg(format('%s:%s', c.relname, p.priv) order by c.relname, p.priv)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as p(priv)
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
     and has_table_privilege('anon', c.oid, p.priv)),
  null,
  'anon has no privilege on any public table or view'
);

select is(
  (select array_agg(format('%s:%s', c.relname, p.priv) order by c.relname, p.priv)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as p(priv)
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
     and has_table_privilege('authenticated', c.oid, p.priv)),
  array[
    'notes:DELETE', 'notes:INSERT', 'notes:SELECT', 'notes:UPDATE',
    'page_html:DELETE', 'page_html:INSERT', 'page_html:SELECT', 'page_html:UPDATE',
    'pages:DELETE', 'pages:INSERT', 'pages:SELECT', 'pages:UPDATE',
    'progress:DELETE', 'progress:INSERT', 'progress:SELECT', 'progress:UPDATE',
    'snippets:DELETE', 'snippets:INSERT', 'snippets:SELECT', 'snippets:UPDATE',
    'topics:DELETE', 'topics:INSERT', 'topics:SELECT', 'topics:UPDATE',
    'whiteboards:DELETE', 'whiteboards:INSERT', 'whiteboards:SELECT', 'whiteboards:UPDATE'
  ],
  'authenticated has exactly select/insert/update/delete on the data tables, nothing on app_owner'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')),
  array['get_shared', 'get_shared_board'],
  'anon can execute only get_shared and get_shared_board'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  array['database_size', 'get_shared', 'get_shared_board', 'is_owner', 'list_media', 'save_html_page', 'search_workspace'],
  'authenticated can execute only database_size, get_shared, get_shared_board, is_owner, list_media, save_html_page and search_workspace'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from unnest(p.proconfig) as c where c like 'search_path=%')),
  null,
  'every public function pins search_path'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef),
  array['database_size', 'get_shared', 'get_shared_board', 'is_owner'],
  'only database_size, get_shared, get_shared_board and is_owner are security definer'
);

select is(
  (select array_agg(format('%s:%s:%s', p.proname, p.prosecdef, p.proconfig @> array['search_path=""']) order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private'),
  array['board_text:f:t', 'media_is_shared:t:t', 'search_doc:f:t', 'search_excerpt:f:t', 'search_words:f:t', 'tags_text:f:t'],
  'private holds media_is_shared (security definer) and the search helpers (invoker), all with search_path pinned'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'EXECUTE')),
  array['media_is_shared'],
  'anon can execute only media_is_shared in private'
);

select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'app_owner'),
  0,
  'app_owner has no policies'
);

select is(
  (select array_agg(format('%s:%s', tablename, policyname) order by tablename)
   from pg_policies where schemaname = 'public'),
  array[
    'notes:notes_owner_all', 'page_html:page_html_owner_all', 'pages:pages_owner_all', 'progress:progress_owner_all',
    'snippets:snippets_owner_all', 'topics:topics_owner_all', 'whiteboards:whiteboards_owner_all'
  ],
  'one policy per data table'
);

select is(
  (select array_agg(distinct r::text) from pg_policies, unnest(roles) as r where schemaname = 'public'),
  array['authenticated'],
  'policies apply to authenticated only (none for anon)'
);

select is(
  (select array_agg(distinct cmd::text) from pg_policies where schemaname = 'public'),
  array['ALL'],
  'every policy covers all commands'
);

select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'),
  array['app_owner', 'notes', 'page_html', 'pages', 'progress', 'snippets', 'topics', 'whiteboards'],
  'public has exactly the planned tables'
);

select * from finish();
rollback;
