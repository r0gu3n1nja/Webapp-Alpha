-- S1 (PR 6b): share payloads carry only what the share page shows.
-- The renderer never shows an internal link's own text or title: it shows the live title of an
-- item in the bundle or "Unavailable item". So get_shared rewrites every internal link in page
-- Markdown and snippet descriptions:
--   item in the bundle      -> [link](/topics/shared/<page> | /snippets/<id> | /boards/<id>)
--   anything else           -> [Unavailable item](/<kind>/unavailable)   (no hidden ids)
--   embed block             -> keeps its fixed word and mode, path as above
--   internal definitions    -> dropped
-- If an internal link survives (link text nested deeper than the patterns know, an image of an
-- internal path), the whole field becomes "This content can't be shown." (fail closed).
-- Twin of sanitizeSharedMarkdown in src/utils/internalLinks.ts: same patterns, same output.
-- Known gap (accepted): link syntax inside code spans and code blocks is rewritten too.

-- Every match of p_re in p_md, left to right, non-overlapping, with up to three groups.
create function public.share_md_matches(p_md text, p_re text, p_flags text)
returns table (pos integer, len integer, g1 text, g2 text, g3 text)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_start integer := 1;
begin
  loop
    pos := regexp_instr(p_md, p_re, v_start, 1, 0, p_flags);
    exit when pos = 0;
    len := length(regexp_substr(p_md, p_re, pos, 1, p_flags));
    g1 := regexp_substr(p_md, p_re, pos, 1, p_flags, 1);
    g2 := regexp_substr(p_md, p_re, pos, 1, p_flags, 2);
    g3 := regexp_substr(p_md, p_re, pos, 1, p_flags, 3); -- null when the pattern has fewer groups
    return next;
    v_start := pos + greatest(len, 1);
  end loop;
end;
$$;

-- The item an internal href points at, as {kind, id}, or null (matchInternalHref).
create function public.share_md_item(p_href text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  with h as (
    select regexp_replace(regexp_replace(p_href, '^\s+|\s+$', '', 'g'), '[?#].*$', '') as path
  )
  select case
    when left(path, 1) <> '/' then null
    when path ~ '^/boards/[^/?#]+$' then array['board', substring(path from '^/boards/([^/?#]+)$')]
    when path ~ '^/topics/[^/?#]+/[^/?#]+$' then array['page', substring(path from '^/topics/[^/?#]+/([^/?#]+)$')]
    when path ~ '^/topics/[^/?#]+$' then array['topic', substring(path from '^/topics/([^/?#]+)$')]
    when path ~ '^/notes/[^/?#]+$' then array['note', substring(path from '^/notes/([^/?#]+)$')]
    when path ~ '^/snippets/[^/?#]+$' then array['snippet', substring(path from '^/snippets/([^/?#]+)$')]
  end
  from h;
$$;

-- The payload form of one internal link, or null when the href isn't an item link (sharedLink).
create function public.share_md_link(p_href text, p_title text, p_text text, p_pages text[], p_snippets text[], p_boards text[])
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_item text[] := public.share_md_item(p_href);
  v_kept boolean;
  v_path text;
  v_block text[];
begin
  if v_item is null then
    return null;
  end if;
  v_kept := (v_item[1] = 'page' and v_item[2] = any(p_pages))
         or (v_item[1] = 'snippet' and v_item[2] = any(p_snippets))
         or (v_item[1] = 'board' and v_item[2] = any(p_boards));
  v_path := case
    when not v_kept then case v_item[1]
      when 'topic' then '/topics/unavailable'
      when 'page' then '/topics/unavailable/unavailable'
      when 'note' then '/notes/unavailable'
      when 'snippet' then '/snippets/unavailable'
      else '/boards/unavailable' end
    when v_item[1] = 'page' then '/topics/shared/' || v_item[2]
    else '/' || v_item[1] || 's/' || v_item[2]
  end;
  -- An embed block (readItemBlock): fixed word, mode title, simple id.
  v_block := regexp_match(p_href, '^/(snippets|boards)/[A-Za-z0-9_-]+$');
  if p_title in ('embed', 'link') and v_block is not null
     and p_text = (case v_block[1] when 'snippets' then 'snippet' else 'whiteboard' end) then
    return '[' || p_text || '](' || v_path || ' "' || p_title || '")';
  end if;
  return '[' || case when v_kept then 'link' else 'Unavailable item' end || '](' || v_path || ')';
end;
$$;

create function public.share_sanitize_md(p_md text, p_pages text[], p_snippets text[], p_boards text[])
returns text
language plpgsql
stable -- jsonb_build_object is stable, not immutable
set search_path = ''
as $$
declare
  -- Link text with escapes and one level of nested brackets (LINK_TEXT; JS "." = not a line break).
  c_text constant text := '((?:[^\[\]\\]|\\[^\n\r  ]|\[(?:[^\[\]\\]|\\[^\n\r  ])*\])*)';
  c_inline constant text := '(?<!!)\[' || c_text || '\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+("[^"]*"|''[^'']*''|\([^)]*\)))?\s*\)';
  c_reference constant text := '(?<!!)\[' || c_text || '\](?:\[([^\]]*)\])?(?!\()';
  c_definition constant text := '^ {0,3}\[([^\]]+)\]:[ \t]*(<[^>]*>|\S+)(?:\s+(?:"[^"]*"|''[^'']*''|\([^)]*\)))?[ \t]*$';
  c_canonical constant text := '\[(?:link|Unavailable item|snippet|whiteboard)\]\(/(?:topics|notes|snippets|boards)/[^\s)]*(?: "(?:embed|link)")?\)';
  v_defs jsonb := '{}'::jsonb;
  v_labels text[] := '{}'::text[];
  v_md text := p_md;
  v_out text;
  v_cursor integer;
  v_rep text;
  v_href text;
  v_rest text;
  m record;
begin
  if p_md is null or p_md = '' then
    return p_md;
  end if;

  -- Definitions: label -> href, first one wins.
  for m in select * from public.share_md_matches(v_md, c_definition, 'w') loop
    v_rep := lower(regexp_replace(regexp_replace(m.g1, '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g'));
    if not v_defs ? v_rep then
      v_href := case when left(m.g2, 1) = '<' and right(m.g2, 1) = '>' then substr(m.g2, 2, length(m.g2) - 2) else m.g2 end;
      v_defs := v_defs || jsonb_build_object(v_rep, v_href);
      if public.share_md_item(v_href) is not null then
        v_labels := v_labels || v_rep;
      end if;
    end if;
  end loop;

  -- Pass 1: drop definitions of internal links.
  v_out := '';
  v_cursor := 1;
  for m in select * from public.share_md_matches(v_md, c_definition, 'w') loop
    v_href := case when left(m.g2, 1) = '<' and right(m.g2, 1) = '>' then substr(m.g2, 2, length(m.g2) - 2) else m.g2 end;
    v_rep := case when public.share_md_item(v_href) is not null then '' end;
    v_out := v_out || substr(v_md, v_cursor, m.pos - v_cursor) || coalesce(v_rep, substr(v_md, m.pos, m.len));
    v_cursor := m.pos + m.len;
  end loop;
  v_md := v_out || substr(v_md, v_cursor);

  -- Pass 2: inline links.
  v_out := '';
  v_cursor := 1;
  for m in select * from public.share_md_matches(v_md, c_inline, '') loop
    v_href := case when left(m.g2, 1) = '<' and right(m.g2, 1) = '>' then substr(m.g2, 2, length(m.g2) - 2) else m.g2 end;
    v_rep := public.share_md_link(v_href, substr(m.g3, 2, length(m.g3) - 2), m.g1, p_pages, p_snippets, p_boards);
    v_out := v_out || substr(v_md, v_cursor, m.pos - v_cursor) || coalesce(v_rep, substr(v_md, m.pos, m.len));
    v_cursor := m.pos + m.len;
  end loop;
  v_md := v_out || substr(v_md, v_cursor);

  -- Pass 3: reference links (full, collapsed, shortcut) to internal definitions.
  v_out := '';
  v_cursor := 1;
  for m in select * from public.share_md_matches(v_md, c_reference, '') loop
    v_href := v_defs ->> lower(regexp_replace(regexp_replace(
      case when m.g2 is null or m.g2 = '' then m.g1 else m.g2 end, '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g'));
    v_rep := case when v_href is not null then public.share_md_link(v_href, null, m.g1, p_pages, p_snippets, p_boards) end;
    v_out := v_out || substr(v_md, v_cursor, m.pos - v_cursor) || coalesce(v_rep, substr(v_md, m.pos, m.len));
    v_cursor := m.pos + m.len;
  end loop;
  v_md := v_out || substr(v_md, v_cursor);

  -- Fail closed if anything internal is left outside the rewritten forms.
  v_rest := regexp_replace(v_md, c_canonical, '', 'g');
  if v_rest ~ '(?:\]\(\s*<?|\]:[ \t]*<?)/(?:topics|notes|snippets|boards)/'
     or v_md ~ '\]\[(?:link|Unavailable item)\]\('
     or exists (select 1 from unnest(v_labels) l where strpos(lower(v_rest), '[' || l || ']') > 0) then
    return 'This content can''t be shown.';
  end if;
  return v_md;
end;
$$;

revoke execute on function public.share_md_matches(text, text, text) from public, anon, authenticated;
revoke execute on function public.share_md_item(text) from public, anon, authenticated;
revoke execute on function public.share_md_link(text, text, text, text[], text[], text[]) from public, anon, authenticated;
revoke execute on function public.share_sanitize_md(text, text[], text[], text[]) from public, anon, authenticated;

-- get_shared as in 20261130140200_share_links.sql, with Markdown fields sanitised.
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
    v_pages := array(select p.id::text from public.pages p where p.topic_id = v_topic.id and p.visibility = 'link');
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
        where p.topic_id = v_topic.id and p.visibility = 'link'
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
              where p.id = w.page_id and p.topic_id = v_topic.id and p.visibility = 'link'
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
