-- Firecrawl integration: auto-refresh tracking columns, event_changes audit log,
-- daily credit usage table, performance indexes, and strict read-only public RLS.

alter table public.events
  add column if not exists last_checked_at timestamptz,
  add column if not exists last_changed_at timestamptz,
  add column if not exists refresh_fail_count integer not null default 0 check (refresh_fail_count >= 0),
  add column if not exists needs_review boolean not null default false,
  add column if not exists manually_edited_fields jsonb not null default '[]'::jsonb,
  add column if not exists auto_update_enabled boolean not null default true,
  add column if not exists suggested_status text,
  add column if not exists review_reason text;

create table if not exists public.event_changes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  field text not null,
  old_value text,
  new_value text,
  source text not null default 'firecrawl',
  created_at timestamptz not null default now()
);

create index if not exists event_changes_event_created_idx
  on public.event_changes (event_id, created_at desc);

create table if not exists public.firecrawl_usage_daily (
  usage_date date primary key,
  calls_count integer not null default 0 check (calls_count >= 0),
  success_count integer not null default 0 check (success_count >= 0),
  failure_count integer not null default 0 check (failure_count >= 0),
  updated_at timestamptz not null default now()
);

create or replace function public.record_firecrawl_usage(
  p_usage_date date,
  p_success boolean default true
)
returns public.firecrawl_usage_daily
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.firecrawl_usage_daily%rowtype;
begin
  insert into public.firecrawl_usage_daily (usage_date, calls_count, success_count, failure_count, updated_at)
  values (
    p_usage_date,
    1,
    case when p_success then 1 else 0 end,
    case when p_success then 0 else 1 end,
    now()
  )
  on conflict (usage_date) do update set
    calls_count = firecrawl_usage_daily.calls_count + 1,
    success_count = firecrawl_usage_daily.success_count + case when p_success then 1 else 0 end,
    failure_count = firecrawl_usage_daily.failure_count + case when p_success then 0 else 1 end,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.record_firecrawl_usage(date, boolean) from public, anon, authenticated;
grant execute on function public.record_firecrawl_usage(date, boolean) to service_role;

-- Performance indexes requested for event queries and auto-refresh scheduling.
create index if not exists events_start_time_idx
  on public.events (start_time);

create index if not exists events_community_id_all_idx
  on public.events (community_id);

create index if not exists events_auto_update_start_time_idx
  on public.events (auto_update_enabled, start_time);

create index if not exists events_needs_review_idx
  on public.events (needs_review)
  where deleted_at is null;

-- Lock down internal tables and ensure public RLS on events allows READ only.
alter table public.events enable row level security;
alter table public.event_changes enable row level security;
alter table public.firecrawl_usage_daily enable row level security;

revoke all on public.event_changes, public.firecrawl_usage_daily from anon, authenticated;
revoke insert, update, delete on public.events from anon, authenticated;

drop policy if exists "Public can read published events" on public.events;
create policy "Public can read published events" on public.events
  for select using (status = 'published' and deleted_at is null);
