-- Owner-only row-level security (PR 5a).
-- The Owner is the auth user in app_owner, never an editable role column.
-- No policy targets anon: anonymous reads go only through get_shared*.

-- security definer: app_owner has no grants, so policies can't read it directly.
create function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_owner where owner_id = (select auth.uid())
  );
$$;

revoke execute on function public.is_owner() from public, anon, authenticated;
grant execute on function public.is_owner() to authenticated;

create policy topics_owner_all on public.topics
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_owner()))
  with check (owner_id = (select auth.uid()) and (select public.is_owner()));

-- Mirrors canViewPage: the Owner must own both the page and its topic.
create policy pages_owner_all on public.pages
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_owner()))
  with check (
    owner_id = (select auth.uid())
    and (select public.is_owner())
    and exists (
      select 1 from public.topics t
      where t.id = pages.topic_id and t.owner_id = (select auth.uid())
    )
  );

create policy notes_owner_all on public.notes
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_owner()))
  with check (owner_id = (select auth.uid()) and (select public.is_owner()));

create policy snippets_owner_all on public.snippets
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_owner()))
  with check (owner_id = (select auth.uid()) and (select public.is_owner()));

create policy whiteboards_owner_all on public.whiteboards
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_owner()))
  with check (owner_id = (select auth.uid()) and (select public.is_owner()));

create policy progress_owner_all on public.progress
  for all to authenticated
  using (user_id = (select auth.uid()) and (select public.is_owner()))
  with check (user_id = (select auth.uid()) and (select public.is_owner()));
