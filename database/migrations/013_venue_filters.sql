-- 013: Add filterable public facility columns and indexes to venues
-- Note: public.venues has a public SELECT RLS policy ("Public can read venues").
-- None of these columns hold private information or PII.

alter table public.venues
  add column if not exists area text null,
  add column if not exists capacity integer null,
  add column if not exists venue_type text null,
  add column if not exists cost_type text null,
  add column if not exists amenities text[] null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'venues_capacity_nonnegative_check'
  ) then
    alter table public.venues
      add constraint venues_capacity_nonnegative_check
      check (capacity is null or capacity >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'venues_venue_type_check'
  ) then
    alter table public.venues
      add constraint venues_venue_type_check
      check (
        venue_type is null
        or venue_type in (
          'coworking',
          'tech_park',
          'office',
          'auditorium',
          'conference_hall',
          'university',
          'cafe_lounge',
          'hotel',
          'other'
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'venues_cost_type_check'
  ) then
    alter table public.venues
      add constraint venues_cost_type_check
      check (
        cost_type is null
        or cost_type in ('free', 'paid', 'sponsored')
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'venues_amenities_check'
  ) then
    alter table public.venues
      add constraint venues_amenities_check
      check (
        amenities is null
        or amenities <@ array['projector', 'wifi', 'mic', 'parking']::text[]
      );
  end if;
end $$;

create index if not exists venues_area_lower_idx
  on public.venues (lower(trim(area)))
  where area is not null;

create index if not exists venues_capacity_idx
  on public.venues (capacity)
  where capacity is not null;

create index if not exists venues_venue_type_idx
  on public.venues (venue_type)
  where venue_type is not null;

create index if not exists venues_cost_type_idx
  on public.venues (cost_type)
  where cost_type is not null;

create index if not exists venues_amenities_gin_idx
  on public.venues using gin (amenities)
  where amenities is not null;
