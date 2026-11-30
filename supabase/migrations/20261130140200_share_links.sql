-- Share links (PR 5a): server-managed tokens and the only anonymous read path.
-- A topic token opens the topic with its link pages, snippets and boards.
-- Snippet and board tokens open that single item. Notes are never shared.
-- Responses carry display fields only: no owner ids, visibility, tokens or
-- ids of hidden items.

-- The client never chooses a token:
--   not 'link'                          -> token cleared (old link dies)
--   insert as 'link' / entering 'link'  -> fresh token
--   update setting token to null        -> fresh token (rotate; old link dies)
--   any other token change              -> error
create function public.manage_share_token()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.visibility <> 'link' then
    new.share_token := null;
  elsif tg_op = 'INSERT' or old.visibility <> 'link' or new.share_token is null then
    new.share_token := gen_random_uuid();
  elsif new.share_token is distinct from old.share_token then
    raise exception 'share_token is managed by the server; set it to null to rotate'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger topics_manage_share_token before insert or update on public.topics
  for each row execute function public.manage_share_token();
create trigger snippets_manage_share_token before insert or update on public.snippets
  for each row execute function public.manage_share_token();
create trigger whiteboards_manage_share_token before insert or update on public.whiteboards
  for each row execute function public.manage_share_token();

revoke execute on function public.manage_share_token() from public, anon, authenticated;

-- security definer bypasses RLS, so every query below filters on 'link' itself.
create function public.get_shared(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_token uuid;
  v_topic public.topics;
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
            'contentMd', p.content_md,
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
            'description', s.description,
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

  select jsonb_build_object(
    'kind', 'snippet',
    'snippet', jsonb_build_object(
      'title', s.title,
      'language', s.language,
      'code', s.code,
      'description', s.description,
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

-- A board's scene inside a shared topic; kept out of get_shared because scenes are large.
create function public.get_shared_board(p_token text, p_board_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_token is null or p_board_id is null
     or p_token !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;

  select jsonb_build_object(
    'title', w.title,
    'scene', w.scene,
    'updatedAt', w.updated_at
  ) into v_result
  from public.whiteboards w
  join public.topics t on t.id = w.topic_id
  where t.share_token = p_token::uuid
    and t.visibility = 'link'
    and w.id = p_board_id
    and w.visibility = 'link';

  return v_result;
end;
$$;

revoke execute on function public.get_shared(text) from public, anon, authenticated;
revoke execute on function public.get_shared_board(text, uuid) from public, anon, authenticated;
grant execute on function public.get_shared(text) to anon, authenticated;
grant execute on function public.get_shared_board(text, uuid) to anon, authenticated;
