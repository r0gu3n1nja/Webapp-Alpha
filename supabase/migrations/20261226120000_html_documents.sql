-- v2 step 3: HTML documents.
-- A document is a `pages` row; an HTML one also has its file in `page_html`. Its `content_md` holds only
-- search text. Additive: clients that don't know the new columns keep working and write Markdown pages.
-- HTML pages stay out of every share payload until documents have their own share links (step 5).

alter table public.pages
  add column format text not null default 'markdown' check (format in ('markdown', 'html')),
  add column cover text check (cover ~ '^(flow|core|blocks|lines|grid|map|queue)-[1-6]$');

-- The uploaded file, exactly as it is (untrusted). Its own table, so `select *` on pages stays small.
create table public.page_html (
  page_id uuid primary key references public.pages (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id),
  source text not null check (octet_length(source) <= 5242880)
);

alter table public.page_html enable row level security;
revoke all on table public.page_html from anon, authenticated;
grant select, insert, update, delete on table public.page_html to authenticated;

-- The page must be the Owner's own and an HTML one.
create policy page_html_owner_all on public.page_html
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_owner()))
  with check (
    owner_id = (select auth.uid())
    and (select public.is_owner())
    and exists (
      select 1 from public.pages p
      where p.id = page_html.page_id and p.owner_id = (select auth.uid()) and p.format = 'html'
    )
  );

-- Writes an HTML page and its file together: an error in either undoes both. Runs with the caller's
-- rights, so row-level security applies.
--   p_replace false: creates the page; null (and no change) when the id already exists.
--   p_replace true:  new search text and file for an existing HTML page; everything else stays.
create function public.save_html_page(p_page jsonb, p_source text, p_replace boolean)
returns public.pages
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_in public.pages := jsonb_populate_record(null::public.pages, p_page);
  v_page public.pages;
begin
  if p_replace then
    update public.pages p set content_md = v_in.content_md
    where p.id = v_in.id and p.format = 'html'
    returning p.* into v_page;
    if not found then
      raise exception 'There is no HTML document with this id' using errcode = 'no_data_found';
    end if;
  else
    -- The fallbacks repeat the column defaults of public.pages.
    insert into public.pages (id, topic_id, title, content_md, sort_order, visibility, format, cover, created_at, updated_at)
    values (
      v_in.id, v_in.topic_id, coalesce(v_in.title, ''), coalesce(v_in.content_md, ''), coalesce(v_in.sort_order, 0),
      coalesce(v_in.visibility, 'private'), 'html', v_in.cover, coalesce(v_in.created_at, now()), coalesce(v_in.updated_at, now())
    )
    on conflict (id) do nothing
    returning * into v_page;
    if not found then
      return null;
    end if;
  end if;

  insert into public.page_html (page_id, source) values (v_page.id, p_source)
  on conflict (page_id) do update set source = excluded.source;
  return v_page;
end;
$$;

revoke execute on function public.save_html_page(jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.save_html_page(jsonb, text, boolean) to authenticated;

-- As in 20261205120000_search.sql, but reading only the first 200,000 characters of each text. Postgres
-- rejects a tsvector over 1 MB, so a page with more dense text could not be saved at all. The worst case
-- is 4 bytes per character (a one-character word and its space take 8), so 200,000 stay below the limit.
-- Existing index entries stay valid: the result differs only for longer texts.
create or replace function private.search_doc(p_title text, p_body text)
returns tsvector
language sql
immutable
parallel safe
set search_path = ''
as $$
  select setweight(to_tsvector('simple'::regconfig, private.search_words(left(p_title, 200000))), 'A')
    || setweight(to_tsvector('simple'::regconfig, private.search_words(left(p_body, 200000))), 'B');
$$;

-- As in 20261204120000_media_bucket.sql, but only Markdown pages count: an HTML page is not shared.
create or replace function private.media_is_shared(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'
    and (
      exists (
        select 1
        from public.pages p
        join public.topics t on t.id = p.topic_id
        where p.visibility = 'link' and t.visibility = 'link'
          and p.format = 'markdown'
          and strpos(p.content_md, 'media:' || p_name) > 0
      )
      or exists (
        select 1
        from public.snippets s
        where s.visibility = 'link'
          and strpos(s.description, 'media:' || p_name) > 0
      )
    );
$$;

-- get_shared as in 20261203120000_share_sanitize.sql, without HTML pages: not in the list, links to them
-- are unavailable, and a board shows without its page reference.
create or replace function public.get_shared(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_token uuid;
  v_topic public.topics;
  v_pages text[];
  v_snippets text[];
  v_boards text[];
  v_result jsonb;
begin
  if p_token is null
     or p_token !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  v_token := p_token::uuid;

  select * into v_topic
  from public.topics t
  where t.share_token = v_token and t.visibility = 'link';

  if found then
    -- The bundle's items: internal links to anything else are rewritten as unavailable.
    v_pages := array(select p.id::text from public.pages p where p.topic_id = v_topic.id and p.visibility = 'link' and p.format = 'markdown');
    v_snippets := array(select s.id::text from public.snippets s where s.topic_id = v_topic.id and s.visibility = 'link');
    v_boards := array(select w.id::text from public.whiteboards w where w.topic_id = v_topic.id and w.visibility = 'link');

    return jsonb_build_object(
      'kind', 'topic',
      'topic', jsonb_build_object(
        'name', v_topic.name,
        'description', v_topic.description,
        'color', v_topic.color,
        'icon', v_topic.icon,
        'updatedAt', v_topic.updated_at
      ),
      'pages', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'title', p.title,
            'contentMd', public.share_sanitize_md(p.content_md, v_pages, v_snippets, v_boards),
            'order', p.sort_order,
            'updatedAt', p.updated_at
          ) order by p.sort_order, p.created_at
        )
        from public.pages p
        where p.topic_id = v_topic.id and p.visibility = 'link' and p.format = 'markdown'
      ), '[]'::jsonb),
      'snippets', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', s.id,
            'title', s.title,
            'language', s.language,
            'code', s.code,
            'description', public.share_sanitize_md(s.description, v_pages, v_snippets, v_boards),
            'tags', to_jsonb(s.tags),
            'updatedAt', s.updated_at
          ) order by s.updated_at desc
        )
        from public.snippets s
        where s.topic_id = v_topic.id and s.visibility = 'link'
      ), '[]'::jsonb),
      'boards', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', w.id,
            'title', w.title,
            -- A private page stays hidden: the board shows without its page reference.
            'pageId', (
              select p.id from public.pages p
              where p.id = w.page_id and p.topic_id = v_topic.id and p.visibility = 'link' and p.format = 'markdown'
            ),
            'updatedAt', w.updated_at
          ) order by w.updated_at desc
        )
        from public.whiteboards w
        where w.topic_id = v_topic.id and w.visibility = 'link'
      ), '[]'::jsonb)
    );
  end if;

  -- A single snippet keeps nothing: every internal link in its description is unavailable.
  select jsonb_build_object(
    'kind', 'snippet',
    'snippet', jsonb_build_object(
      'title', s.title,
      'language', s.language,
      'code', s.code,
      'description', public.share_sanitize_md(s.description, '{}', '{}', '{}'),
      'tags', to_jsonb(s.tags),
      'updatedAt', s.updated_at
    )
  ) into v_result
  from public.snippets s
  where s.share_token = v_token and s.visibility = 'link';

  if v_result is not null then
    return v_result;
  end if;

  select jsonb_build_object(
    'kind', 'whiteboard',
    'board', jsonb_build_object(
      'title', w.title,
      'scene', w.scene,
      'updatedAt', w.updated_at
    )
  ) into v_result
  from public.whiteboards w
  where w.share_token = v_token and w.visibility = 'link';

  return v_result;
end;
$$;
