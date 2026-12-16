-- Communities system: slug, uniqueness, event.community_id reference, public read policy, and logo storage bucket.

alter table public.communities
  add column if not exists slug text,
  add column if not exists updated_at timestamptz not null default now();

-- Backfill slug for any existing rows that lack one before enforcing NOT NULL.
update public.communities
set slug = trim(both '-' from regexp_replace(lower(trim(name)), '[^a-z0-9]+', '-', 'g'))
where slug is null or length(trim(slug)) = 0;

update public.communities
set slug = 'community-' || substr(id::text, 1, 8)
where slug is null or length(trim(slug)) = 0;

alter table public.communities
  alter column slug set not null;

create unique index if not exists communities_name_lower_unique_idx
  on public.communities (lower(trim(name)));

create unique index if not exists communities_slug_unique_idx
  on public.communities (slug);

alter table public.events
  add column if not exists community_id uuid references public.communities(id) on delete set null;

create index if not exists events_community_id_idx
  on public.events (community_id)
  where deleted_at is null;

drop policy if exists "Published organizers are public" on public.communities;
drop policy if exists "Public can read communities" on public.communities;
create policy "Public can read communities" on public.communities
  for select using (true);

create or replace view public.public_events with (security_barrier = true) as
select
  id, slug, name, description, event_type, tags,
  start_at, end_at, start_date, start_time, end_date, end_time, timezone,
  attendance_mode, venue_name, address, city, online_details,
  organizer_name, organizer_website, organizer_logo_url,
  sponsors, speakers, agenda_items,
  registration_url, registration_fee_type, registration_amount,
  registration_currency, registration_deadline, registration_status,
  banner_url, source_url, source_platform,
  community_id
from public.events
where status = 'published' and deleted_at is null;

grant select on public.public_events to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('community-logos', 'community-logos', true, 524288, array['image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read community logos" on storage.objects;
create policy "Public can read community logos" on storage.objects
  for select using (bucket_id = 'community-logos');
