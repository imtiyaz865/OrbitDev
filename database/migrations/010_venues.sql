-- 010: Venues master table, aliases, RLS, and events.venue_id foreign key

create table if not exists public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text null,
  city text null default 'Hyderabad',
  maps_url text null,
  aliases text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists venues_name_lower_unique_idx
  on public.venues (lower(trim(name)));

create index if not exists venues_aliases_gin_idx
  on public.venues using gin (aliases);

alter table public.venues enable row level security;

drop policy if exists "Public can read venues" on public.venues;
create policy "Public can read venues"
  on public.venues
  for select
  using (true);

alter table public.events
  add column if not exists venue_id uuid null references public.venues(id) on delete set null;

create index if not exists events_venue_id_idx
  on public.events (venue_id)
  where deleted_at is null;
