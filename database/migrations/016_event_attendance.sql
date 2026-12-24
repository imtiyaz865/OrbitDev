-- 016: Private event attendance table (separate from public.events)

begin;

create table if not exists public.event_attendance (
  event_id uuid primary key references public.events(id) on delete cascade,
  actual_attendance integer null check (actual_attendance is null or actual_attendance >= 0),
  registrations_count integer null check (registrations_count is null or registrations_count >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid null
);

-- RLS enabled with NO anon or authenticated policies (backend service role only)
alter table public.event_attendance enable row level security;

commit;
