-- 015: Organiser accounts (separate from Supabase Auth; backend-managed sessions)

begin;

create table if not exists public.organiser_accounts (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  username text not null check (length(trim(username)) >= 3 and length(trim(username)) <= 64),
  password_hash text not null,
  is_active boolean not null default true,
  token_version integer not null default 1 check (token_version >= 1),
  last_login_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists organiser_accounts_username_lower_unique_idx
  on public.organiser_accounts (lower(trim(username)));

create index if not exists organiser_accounts_community_id_idx
  on public.organiser_accounts (community_id);

-- RLS enabled with NO anon or authenticated policies (backend service role only)
alter table public.organiser_accounts enable row level security;

commit;
