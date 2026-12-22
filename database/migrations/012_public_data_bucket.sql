-- 012: Public CDN snapshot bucket ("public-data")
-- Public read-only access for events.json, communities.json, collaborations.json, meta.json.
-- Only the backend service_role can write/upsert objects.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'public-data',
  'public-data',
  true,
  5242880,
  array['application/json']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read public-data snapshots" on storage.objects;
create policy "Public can read public-data snapshots"
  on storage.objects
  for select
  using (bucket_id = 'public-data');
