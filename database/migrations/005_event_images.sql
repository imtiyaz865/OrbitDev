-- Optimized responsive event images (400w/800w/1200w WebP, 24px blur placeholder,
-- dominant hex color, intrinsic dimensions) and public "event-images" storage bucket.

alter table public.events
  add column if not exists image_url_400 text,
  add column if not exists image_url_800 text,
  add column if not exists image_url_1200 text,
  add column if not exists image_blur text,
  add column if not exists image_color text,
  add column if not exists image_width integer,
  add column if not exists image_height integer;

create or replace view public.public_events with (security_barrier = true) as
select
  id, slug, name, description, event_type, tags,
  start_at, end_at, start_date, start_time, end_date, end_time, timezone,
  attendance_mode, venue_name, address, city, online_details,
  organizer_name, organizer_website, organizer_logo_url,
  sponsors, speakers, agenda_items,
  registration_url, registration_fee_type, registration_amount,
  registration_currency, registration_deadline, registration_status,
  banner_url, source_url, source_platform, community_id,
  image_url_400, image_url_800, image_url_1200,
  image_blur, image_color, image_width, image_height
from public.events
where status = 'published' and deleted_at is null;

grant select on public.public_events to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-images', 'event-images', true, 10485760, array['image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read event images" on storage.objects;
create policy "Public can read event images" on storage.objects
  for select using (bucket_id = 'event-images');
