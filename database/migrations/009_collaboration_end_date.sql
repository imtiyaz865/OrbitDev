-- 009: Collaboration date ranges

alter table public.collaborations
  add column if not exists event_end_date date null;

alter table public.collaborations
  drop constraint if exists collaborations_event_end_after_start;

alter table public.collaborations
  add constraint collaborations_event_end_after_start
  check (event_end_date is null or event_end_date >= event_date);
