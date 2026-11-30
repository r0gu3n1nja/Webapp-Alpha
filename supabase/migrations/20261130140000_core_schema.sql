-- Learning Hub core schema (PR 5a).
-- Owner-only data. Anonymous visitors never read these tables; share links go
-- through the get_shared* functions (see 20261130140200_share_links.sql).
-- Auto API grants are off on the hosted project, so every grant is explicit,
-- and everything is revoked first so the local stack (which auto-grants) matches.

-- New functions must not be executable by everyone by default.
alter default privileges in schema public revoke execute on functions from public;

-- The single Owner. Inserted once by hand in the SQL Editor after the Owner's
-- first sign-in; no grants, so the app can neither read nor change it.
create table public.app_owner (
  singleton boolean primary key default true check (singleton),
  owner_id uuid not null unique references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id),
  name text not null,
  description text not null default '',
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text check (icon in ('network', 'radar', 'shield', 'lock', 'terminal', 'database')),
  sort_order integer not null default 0,
  visibility text not null default 'private' check (visibility in ('private', 'link')),
  share_token uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint topics_share_token_matches_visibility
    check ((visibility = 'link') = (share_token is not null))
);

-- Pages have no share token: they are shared only through their topic.
create table public.pages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id),
  topic_id uuid not null references public.topics (id) on delete cascade,
  title text not null default '',
  content_md text not null default '',
  sort_order integer not null default 0,
  visibility text not null default 'private' check (visibility in ('private', 'link')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Target of the composite FKs that keep a note's/board's page inside its topic.
  unique (topic_id, id)
);

-- Notes are never shared: no visibility, no share token.
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id),
  title text not null default '',
  content_md text not null default '',
  tags text[] not null default '{}',
  topic_id uuid references public.topics (id) on delete set null,
  page_id uuid references public.pages (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notes_page_in_topic foreign key (topic_id, page_id)
    references public.pages (topic_id, id) on delete set null (page_id)
);

create table public.snippets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id),
  title text not null default '',
  language text not null default 'plaintext',
  code text not null default '',
  description text not null default '',
  tags text[] not null default '{}',
  topic_id uuid references public.topics (id) on delete set null,
  visibility text not null default 'private' check (visibility in ('private', 'link')),
  share_token uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint snippets_share_token_matches_visibility
    check ((visibility = 'link') = (share_token is not null))
);

create table public.whiteboards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id),
  title text not null default '',
  scene jsonb not null default '{}'::jsonb,
  topic_id uuid references public.topics (id) on delete set null,
  page_id uuid references public.pages (id) on delete set null,
  visibility text not null default 'private' check (visibility in ('private', 'link')),
  share_token uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whiteboards_page_in_topic foreign key (topic_id, page_id)
    references public.pages (topic_id, id) on delete set null (page_id),
  constraint whiteboards_share_token_matches_visibility
    check ((visibility = 'link') = (share_token is not null))
);

create table public.progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  page_id uuid not null references public.pages (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, page_id)
);

create index notes_topic_id_idx on public.notes (topic_id);
create index notes_page_id_idx on public.notes (page_id);
create index snippets_topic_id_idx on public.snippets (topic_id);
create index whiteboards_topic_id_idx on public.whiteboards (topic_id);
create index whiteboards_page_id_idx on public.whiteboards (page_id);
create index progress_page_id_idx on public.progress (page_id);

-- Server time on every update. Inserts keep supplied timestamps (the import keeps history).
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger topics_set_updated_at before update on public.topics
  for each row execute function public.set_updated_at();
create trigger pages_set_updated_at before update on public.pages
  for each row execute function public.set_updated_at();
create trigger notes_set_updated_at before update on public.notes
  for each row execute function public.set_updated_at();
create trigger snippets_set_updated_at before update on public.snippets
  for each row execute function public.set_updated_at();
create trigger whiteboards_set_updated_at before update on public.whiteboards
  for each row execute function public.set_updated_at();

revoke execute on function public.set_updated_at() from public, anon, authenticated;

alter table public.app_owner enable row level security;
alter table public.topics enable row level security;
alter table public.pages enable row level security;
alter table public.notes enable row level security;
alter table public.snippets enable row level security;
alter table public.whiteboards enable row level security;
alter table public.progress enable row level security;

revoke all on table
  public.app_owner, public.topics, public.pages, public.notes,
  public.snippets, public.whiteboards, public.progress
from anon, authenticated;

grant select, insert, update, delete on table
  public.topics, public.pages, public.notes,
  public.snippets, public.whiteboards, public.progress
to authenticated;
