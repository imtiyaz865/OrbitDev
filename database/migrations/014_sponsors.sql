-- 014: Sponsors, sponsorships, sponsor_summary view, and sponsor-logos bucket

begin;

create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  website text null,
  industry text null,
  logo_path text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists sponsors_name_lower_unique_idx
  on public.sponsors (lower(trim(name)));

create index if not exists sponsors_industry_lower_idx
  on public.sponsors (lower(trim(industry)))
  where industry is not null;

create table if not exists public.sponsorships (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  event_id uuid null references public.events(id) on delete set null,
  event_name text not null check (length(trim(event_name)) > 0),
  event_date date null,
  venue_id uuid null references public.venues(id) on delete set null,
  community_id uuid null references public.communities(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists sponsorships_sponsor_event_unique_idx
  on public.sponsorships (sponsor_id, event_id)
  where event_id is not null;

create unique index if not exists sponsorships_sponsor_legacy_event_unique_idx
  on public.sponsorships (sponsor_id, lower(trim(event_name)), coalesce(event_date, date '0001-01-01'))
  where event_id is null;

create index if not exists sponsorships_sponsor_id_idx on public.sponsorships (sponsor_id);
create index if not exists sponsorships_event_id_idx on public.sponsorships (event_id) where event_id is not null;
create index if not exists sponsorships_venue_id_idx on public.sponsorships (venue_id) where venue_id is not null;
create index if not exists sponsorships_community_id_idx on public.sponsorships (community_id) where community_id is not null;

-- RLS enabled on sponsors and sponsorships with NO anon or authenticated policies
alter table public.sponsors enable row level security;
alter table public.sponsorships enable row level security;

-- sponsor_summary view: past events only (excludes upcoming, draft, archived, cancelled, and soft-deleted)
create or replace view public.sponsor_summary
with (security_invoker = true) as
with past_sponsorships as (
  select
    s.id as sponsorship_id,
    s.sponsor_id,
    s.event_id,
    coalesce(e.name, s.event_name) as resolved_event_name,
    coalesce(e.start_date, s.event_date) as resolved_event_date,
    coalesce(e.venue_id, s.venue_id) as resolved_venue_id,
    coalesce(v.name, e.venue_name) as resolved_venue_name,
    coalesce(s.community_id, e.community_id) as primary_community_id
  from public.sponsorships s
  left join public.events e on e.id = s.event_id
  left join public.venues v on v.id = coalesce(e.venue_id, s.venue_id)
  where
    (
      s.event_id is null
      and (s.event_date is null or s.event_date < (now() at time zone 'Asia/Kolkata')::date)
    )
    or (
      s.event_id is not null
      and e.id is not null
      and e.deleted_at is null
      and e.status = 'published'
      and coalesce(lower(trim(e.registration_status)), '') <> 'cancelled'
      and e.start_date is not null
      and e.start_date < (now() at time zone 'Asia/Kolkata')::date
    )
),
latest_sponsorship as (
  select distinct on (sponsor_id)
    sponsor_id,
    resolved_event_name as recent_event_name,
    resolved_event_date as recent_event_date,
    resolved_venue_id as recent_venue_id,
    resolved_venue_name as recent_venue_name
  from past_sponsorships
  order by sponsor_id, resolved_event_date desc nulls last, sponsorship_id desc
),
sponsor_communities as (
  select distinct
    ps.sponsor_id,
    cid as community_id
  from past_sponsorships ps
  left join public.event_communities ec on ec.event_id = ps.event_id
  cross join lateral (
    values (ps.primary_community_id), (ec.community_id)
  ) as c(cid)
  where cid is not null
)
select
  sp.id,
  sp.name,
  sp.website,
  sp.industry,
  sp.logo_path,
  sp.created_at,
  sp.updated_at,
  count(distinct coalesce(ps.event_id::text, 'legacy:' || ps.sponsorship_id::text))::int as total_events_sponsored,
  ls.recent_event_name,
  ls.recent_event_date,
  ls.recent_venue_id,
  ls.recent_venue_name,
  coalesce(
    (select array_agg(sc.community_id order by sc.community_id) from sponsor_communities sc where sc.sponsor_id = sp.id),
    '{}'::uuid[]
  ) as community_ids
from public.sponsors sp
left join past_sponsorships ps on ps.sponsor_id = sp.id
left join latest_sponsorship ls on ls.sponsor_id = sp.id
group by
  sp.id,
  ls.recent_event_name,
  ls.recent_event_date,
  ls.recent_venue_id,
  ls.recent_venue_name;

revoke all on public.sponsor_summary from public, anon, authenticated;

-- Public storage bucket for sponsor logos only (no storage.objects SELECT policy so files cannot be listed)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sponsor-logos', 'sponsor-logos', true, 204800, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

commit;
