-- PR 8: Owner-only full-text search, plus the database size for Settings.
--
-- Each table gets a GIN expression index on `private.search_doc(title, body)`: the row's text with the
-- `simple` dictionary (no stemming, no stop words, so code words such as `sourcetype` or `tstats` stay
-- whole), the title weighted above the body. An index, not a column, so `select *` downloads nothing more.
-- Text is first reduced to plain words (`private.search_words`): link destinations are dropped and
-- every ASCII character that isn't a letter or digit becomes a space. The local demo search
-- (`runAuthorizedSearch` in src/data/queries.ts) splits text the same way; keep the two in step.

create schema if not exists private;

-- Plain words of a text: `[text](destination)` keeps only the text, then ASCII punctuation and
-- spaces separate words. Non-ASCII characters (é, 東京) stay inside words.
create function private.search_words(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(
    regexp_replace(coalesce(p_text, ''), '\]\([^)]*\)', '] ', 'g'),
    '[\x01-\x2F\x3A-\x40\x5B-\x60\x7B-\x7F]+', ' ', 'g'
  );
$$;

-- The text written on a board: every text element of the saved scene.
create function private.board_text(p_scene jsonb)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(string_agg(e->>'text', ' '), '')
  from jsonb_array_elements(
    case when jsonb_typeof(p_scene->'elements') = 'array' then p_scene->'elements' else '[]'::jsonb end
  ) as e
  where e->>'type' = 'text';
$$;

-- Tags as one text (array_to_string is only `stable`, so stored columns can't call it directly).
create function private.tags_text(p_tags text[])
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(string_agg(t, ' '), '') from unnest(p_tags) as t;
$$;

-- The searchable document: title (weight A) and body (weight B). search_workspace must call it with
-- exactly the expressions of the indexes below, or the indexes go unused.
create function private.search_doc(p_title text, p_body text)
returns tsvector
language sql
immutable
parallel safe
set search_path = ''
as $$
  select setweight(to_tsvector('simple'::regconfig, private.search_words(p_title)), 'A')
    || setweight(to_tsvector('simple'::regconfig, private.search_words(p_body)), 'B');
$$;

-- About 120 characters around the first case-insensitive occurrence of p_needle, with the match
-- between chr(2) and chr(3) (the app highlights it by splitting the text, never as HTML).
create function private.search_excerpt(p_body text, p_needle text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  with b as (
    select translate(coalesce(p_body, ''), chr(2) || chr(3), '') as body,
           strpos(lower(translate(coalesce(p_body, ''), chr(2) || chr(3), '')), lower(p_needle)) as pos
  )
  select case
    when pos = 0 then left(body, 120)
    else substr(body, greatest(pos - 50, 1), least(pos - 1, 50))
      || chr(2) || substr(body, pos, length(p_needle)) || chr(3)
      || substr(body, pos + length(p_needle), 60)
  end
  from b;
$$;

revoke all on schema private from public;
revoke execute on function private.search_words(text), private.board_text(jsonb),
  private.tags_text(text[]), private.search_doc(text, text), private.search_excerpt(text, text)
  from public, anon, authenticated;
-- search_workspace runs as the caller.
grant execute on function private.search_words(text), private.board_text(jsonb),
  private.tags_text(text[]), private.search_doc(text, text), private.search_excerpt(text, text) to authenticated;

create index topics_search_idx on public.topics
  using gin (private.search_doc(name, description));
create index pages_search_idx on public.pages
  using gin (private.search_doc(title, content_md));
create index notes_search_idx on public.notes
  using gin (private.search_doc(title, private.tags_text(tags) || ' ' || content_md));
create index snippets_search_idx on public.snippets
  using gin (private.search_doc(title, language || ' ' || private.tags_text(tags) || ' ' || description || ' ' || code));
create index whiteboards_search_idx on public.whiteboards
  using gin (private.search_doc(title, private.board_text(scene)));

-- Owner-only search. Runs with the caller's rights, so row-level security applies as well.
-- Full-text matches first (every word as a prefix, ranked). When there are fewer than 5, rows
-- containing the whole query as a substring follow as `partial` matches (so `type` finds `sourcetype`).
-- At most 50 rows; `excerpt` marks matches with chr(2) … chr(3).
create function public.search_workspace(q text)
returns table (
  kind text, id uuid, topic_id uuid, title text, topic_name text, language text,
  excerpt text, visibility text, updated_at timestamptz, partial boolean
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_text text := left(btrim(coalesce(q, '')), 200);
  v_words text[];
  v_query tsquery;
  v_pattern text;
  v_found integer;
  v_opts text := 'StartSel=' || chr(2) || ', StopSel=' || chr(3) || ', MaxWords=24, MinWords=10, MaxFragments=1';
begin
  if v_text = '' or not (select public.is_owner()) then
    return;
  end if;

  select array_agg(w) into v_words
  from (
    select w from regexp_split_to_table(private.search_words(v_text), ' ') as w where w <> '' limit 8
  ) as s;
  if v_words is null then
    return;
  end if;
  v_query := to_tsquery('simple', (select string_agg(quote_literal(w) || ':*', ' & ') from unnest(v_words) as w));

  return query
  with hits as (
    select 'topic' as kind, t.id, null::uuid as topic_id, t.name as title, null::text as topic_name,
           null::text as language, t.description as body, t.visibility, t.updated_at,
           ts_rank(private.search_doc(t.name, t.description), v_query) as rank
    from public.topics t where private.search_doc(t.name, t.description) @@ v_query
    union all
    select 'page', p.id, p.topic_id, p.title, t.name, null, p.content_md,
           case when p.visibility = 'link' and t.visibility = 'link' then 'link' else 'private' end,
           p.updated_at, ts_rank(private.search_doc(p.title, p.content_md), v_query)
    from public.pages p join public.topics t on t.id = p.topic_id where private.search_doc(p.title, p.content_md) @@ v_query
    union all
    select 'note', n.id, n.topic_id, n.title, t.name, null, n.content_md, null, n.updated_at,
           ts_rank(private.search_doc(n.title, private.tags_text(n.tags) || ' ' || n.content_md), v_query)
    from public.notes n left join public.topics t on t.id = n.topic_id where private.search_doc(n.title, private.tags_text(n.tags) || ' ' || n.content_md) @@ v_query
    union all
    select 'snippet', s.id, s.topic_id, s.title, t.name, s.language, s.description || E'\n' || s.code,
           s.visibility, s.updated_at, ts_rank(private.search_doc(s.title, s.language || ' ' || private.tags_text(s.tags) || ' ' || s.description || ' ' || s.code), v_query)
    from public.snippets s left join public.topics t on t.id = s.topic_id where private.search_doc(s.title, s.language || ' ' || private.tags_text(s.tags) || ' ' || s.description || ' ' || s.code) @@ v_query
    union all
    select 'whiteboard', b.id, b.topic_id, b.title, t.name, null, private.board_text(b.scene),
           b.visibility, b.updated_at, ts_rank(private.search_doc(b.title, private.board_text(b.scene)), v_query)
    from public.whiteboards b left join public.topics t on t.id = b.topic_id where private.search_doc(b.title, private.board_text(b.scene)) @@ v_query
    order by rank desc, updated_at desc
    limit 50
  )
  select h.kind, h.id, h.topic_id, h.title, h.topic_name, h.language,
         ts_headline('simple', translate(h.body, chr(2) || chr(3), ''), v_query, v_opts),
         h.visibility, h.updated_at, false
  from hits h
  order by h.rank desc, h.updated_at desc;

  get diagnostics v_found = row_count;
  if v_found >= 5 or length(v_text) < 2 then
    return;
  end if;

  -- Partial matches: the whole query as a literal substring (ILIKE wildcards escaped).
  v_pattern := '%' || replace(replace(replace(v_text, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  with partial_hits as (
    select 'topic' as kind, t.id, null::uuid as topic_id, t.name as title, null::text as topic_name,
           null::text as language, t.name || E'\n' || t.description as body, t.visibility, t.updated_at
    from public.topics t
    where not private.search_doc(t.name, t.description) @@ v_query and (t.name ilike v_pattern or t.description ilike v_pattern)
    union all
    select 'page', p.id, p.topic_id, p.title, t.name, null, p.title || E'\n' || p.content_md,
           case when p.visibility = 'link' and t.visibility = 'link' then 'link' else 'private' end, p.updated_at
    from public.pages p join public.topics t on t.id = p.topic_id
    where not private.search_doc(p.title, p.content_md) @@ v_query and (p.title ilike v_pattern or p.content_md ilike v_pattern)
    union all
    select 'note', n.id, n.topic_id, n.title, t.name, null,
           n.title || E'\n' || private.tags_text(n.tags) || E'\n' || n.content_md, null, n.updated_at
    from public.notes n left join public.topics t on t.id = n.topic_id
    where not private.search_doc(n.title, private.tags_text(n.tags) || ' ' || n.content_md) @@ v_query
      and (n.title ilike v_pattern or n.content_md ilike v_pattern or private.tags_text(n.tags) ilike v_pattern)
    union all
    select 'snippet', s.id, s.topic_id, s.title, t.name, s.language,
           s.title || E'\n' || s.description || E'\n' || s.code, s.visibility, s.updated_at
    from public.snippets s left join public.topics t on t.id = s.topic_id
    where not private.search_doc(s.title, s.language || ' ' || private.tags_text(s.tags) || ' ' || s.description || ' ' || s.code) @@ v_query
      and (s.title ilike v_pattern or s.description ilike v_pattern or s.code ilike v_pattern
           or s.language ilike v_pattern or private.tags_text(s.tags) ilike v_pattern)
    union all
    select 'whiteboard', b.id, b.topic_id, b.title, t.name, null,
           b.title || E'\n' || private.board_text(b.scene), b.visibility, b.updated_at
    from public.whiteboards b left join public.topics t on t.id = b.topic_id
    where not private.search_doc(b.title, private.board_text(b.scene)) @@ v_query
      and (b.title ilike v_pattern or private.board_text(b.scene) ilike v_pattern)
    order by updated_at desc
    limit 50 - v_found
  )
  select h.kind, h.id, h.topic_id, h.title, h.topic_name, h.language,
         private.search_excerpt(h.body, v_text), h.visibility, h.updated_at, true
  from partial_hits h
  order by h.updated_at desc;
end;
$$;

revoke execute on function public.search_workspace(text) from public, anon, authenticated;
grant execute on function public.search_workspace(text) to authenticated;

-- Size of the whole database in bytes, for the Settings storage card (free tier: 500 MB).
-- Security definer so it doesn't depend on the caller's CONNECT/stats rights; null unless the Owner.
create function public.database_size()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.is_owner() then pg_catalog.pg_database_size(pg_catalog.current_database()) end;
$$;

revoke execute on function public.database_size() from public, anon, authenticated;
grant execute on function public.database_size() to authenticated;
