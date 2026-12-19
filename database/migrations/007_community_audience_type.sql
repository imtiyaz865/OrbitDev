-- 007: Add audience_type to communities and performance indexes

alter table public.communities
  add column if not exists audience_type text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'communities_audience_type_check'
  ) then
    alter table public.communities
      add constraint communities_audience_type_check
      check (audience_type in ('student', 'professional'));
  end if;
end $$;

create index if not exists idx_communities_audience_type
  on public.communities (audience_type);

create index if not exists idx_events_venue_name
  on public.events (venue_name)
  where deleted_at is null;
