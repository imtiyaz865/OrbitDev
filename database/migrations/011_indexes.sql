-- 011: Additional query indexes for public filters and sorting

create index if not exists idx_events_registration_status_active
  on public.events (registration_status)
  where deleted_at is null;

create index if not exists idx_events_published_date_time
  on public.events (start_date, start_time)
  where status = 'published' and deleted_at is null;

create index if not exists idx_communities_slug
  on public.communities (slug);

create index if not exists idx_collaborations_published_sort_order
  on public.collaborations (is_published, sort_order)
  where is_published = true;
