-- 008: Collaborations table, RLS, index, and storage bucket

create table if not exists public.collaborations (
  id uuid primary key default gen_random_uuid(),
  community_name text not null,
  event_name text not null,
  event_date date null,
  date_label text null,
  post_url text null,
  image_url text null,
  sort_order int not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_collaborations_published_sort
  on public.collaborations (is_published, sort_order, event_date desc);

alter table public.collaborations enable row level security;

drop policy if exists "Public can read published collaborations" on public.collaborations;
create policy "Public can read published collaborations"
  on public.collaborations
  for select
  using (is_published = true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'collaboration-images',
  'collaboration-images',
  true,
  1048576,
  array['image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read collaboration images" on storage.objects;
create policy "Public can read collaboration images"
  on storage.objects
  for select
  using (bucket_id = 'collaboration-images');
