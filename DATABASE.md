# Database Documentation

## 1. Database Type, Driver & Connection Setup

- **Database**: Supabase PostgreSQL (`pgcrypto` extension enabled in `001_initial_schema.sql`).
- **ORM / Driver**: `@supabase/supabase-js` `^2.57.4` — no separate ORM (Prisma/Drizzle) is used; queries use the Supabase JS client and PostgreSQL RPCs.
- **Connection Setup**:
  - **Backend**: `backend/src/services/supabase.js` exports `getSupabase()`, which lazily creates a singleton client using `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (`autoRefreshToken: false, persistSession: false`).
  - **Frontend**: `frontend/src/services/supabase.js` uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Admin Supabase Auth only.

### Owner Bootstrap SQL
After creating the owner account in Supabase Auth (with public sign-up disabled), run in the Supabase SQL Editor:
```sql
insert into public.profiles (id, role)
select id, 'owner'
from auth.users
where lower(email) = lower('owner@example.com');
```
The backend requires both `profiles.role = 'owner'` and a matching `OWNER_EMAIL`.

---

## 2. Tables, Columns, Constraints, Defaults & Indexes

### `public.profiles` (`001`)
- `id`: `uuid` `PRIMARY KEY` `REFERENCES auth.users(id) ON DELETE CASCADE`
- `role`: `text` `NOT NULL` `DEFAULT 'admin'` `CHECK (role in ('owner', 'admin'))`
- `created_at`: `timestamptz` `NOT NULL` `DEFAULT now()`

### `public.events` (`001`–`007`, `010`, `011`)
- Direct `SELECT` on `public.events` is not granted to `anon` or `authenticated` (verified in Supabase on 2026-12-27), so the RLS read policy alone does not give them access. Public database reads go through the `public.public_events` view.
- **Core**: `id` (`uuid` PK `DEFAULT gen_random_uuid()`), `slug` (`text` `NOT NULL` `UNIQUE`), `name` (`text` `NOT NULL`), `description` (`text`), `event_type` (`text`), `tags` (`text[]` `NOT NULL` `DEFAULT '{}'`), `status` (`text` `NOT NULL` `DEFAULT 'draft'` `CHECK (status in ('draft', 'published', 'archived'))`)
- **Schedule**: `start_at` (`timestamptz`), `end_at` (`timestamptz`), `start_date` (`date`), `start_time` (`time`), `end_date` (`date`), `end_time` (`time`), `timezone` (`text`)
- **Location**: `attendance_mode` (`text`), `venue_name` (`text`), `address` (`text`), `city` (`text`), `online_details` (`text`), `venue_id` (`uuid` `NULL` `REFERENCES public.venues(id) ON DELETE SET NULL`)
- **Organizer & Community**: `organizer_name` (`text`), `organizer_website` (`text`), `organizer_logo_url` (`text`), `community_id` (`uuid` `REFERENCES public.communities(id) ON DELETE SET NULL`)
- **Structured JSONB**: `sponsors` (`jsonb` `NOT NULL` `DEFAULT '[]'::jsonb`), `speakers` (`jsonb` `NOT NULL` `DEFAULT '[]'::jsonb`), `agenda_items` (`jsonb` `NOT NULL` `DEFAULT '[]'::jsonb`)
- **Registration**: `registration_url` (`text`), `registration_fee_type` (`text`), `registration_amount` (`numeric`), `registration_currency` (`text`), `registration_deadline` (`timestamptz`), `registration_status` (`text`)
- **Media**: `banner_url` (`text`), `original_banner_url` (`text`), `image_url_400` (`text`), `image_url_800` (`text`), `image_url_1200` (`text`), `image_blur` (`text`), `image_color` (`text`), `image_width` (`integer`), `image_height` (`integer`)
- **Extraction / Auto-refresh**: `source_url` (`text`), `source_platform` (`text`), `source_title` (`text`), `extraction_status` (`text` `NOT NULL` `DEFAULT 'manual'`), `extraction_metadata` (`jsonb` `NOT NULL` `DEFAULT '{}'::jsonb`), `field_provenance` (`jsonb` `NOT NULL` `DEFAULT '{}'::jsonb`), `missing_fields` (`text[]` `NOT NULL` `DEFAULT '{}'`), `verification_status` (`text` `NOT NULL` `DEFAULT 'needs_review'`), `extracted_at` (`timestamptz`), `last_verified_at` (`timestamptz`), `last_checked_at` (`timestamptz`), `last_changed_at` (`timestamptz`), `refresh_fail_count` (`integer` `NOT NULL` `DEFAULT 0` `CHECK (refresh_fail_count >= 0)`), `needs_review` (`boolean` `NOT NULL` `DEFAULT false`), `manually_edited_fields` (`jsonb` `NOT NULL` `DEFAULT '[]'::jsonb`), `auto_update_enabled` (`boolean` `NOT NULL` `DEFAULT true`), `suggested_status` (`text`), `review_reason` (`text`)
- **Lifecycle**: `created_by` (`uuid` `REFERENCES auth.users(id) ON DELETE SET NULL`), `created_at` (`timestamptz` `NOT NULL` `DEFAULT now()`), `updated_at` (`timestamptz` `NOT NULL` `DEFAULT now()`), `deleted_at` (`timestamptz`)
- **Constraints**: `published_event_has_required_fields`, `event_end_after_start`
- **Indexes**: `events_public_weekend_idx`, `events_status_updated_idx`, `events_source_url_idx`, `events_deleted_expiry_idx`, `events_community_id_idx`, `events_start_time_idx`, `events_community_id_all_idx`, `events_auto_update_start_time_idx`, `events_needs_review_idx`, `idx_events_venue_name`, `events_venue_id_idx`, `idx_events_registration_status_active`, `idx_events_published_date_time`.

### `public.communities` (`001`, `004`, `007`, `011`)
- `id` (`uuid` PK `DEFAULT gen_random_uuid()`), `name` (`text` `NOT NULL`), `website` (`text`), `logo_url` (`text`), `slug` (`text` `NOT NULL`), `audience_type` (`text` `CHECK (audience_type in ('student', 'professional'))`), `created_at` (`timestamptz` `NOT NULL` `DEFAULT now()`), `updated_at` (`timestamptz` `NOT NULL` `DEFAULT now()`).
- **Indexes**: `communities_name_lower_unique_idx` (`UNIQUE`), `communities_slug_unique_idx` (`UNIQUE`), `idx_communities_audience_type`, `idx_communities_slug`.

### `public.event_communities` (`001`)
- `event_id` (`uuid` `NOT NULL` `REFERENCES public.events(id) ON DELETE CASCADE`), `community_id` (`uuid` `NOT NULL` `REFERENCES public.communities(id) ON DELETE CASCADE`), `PRIMARY KEY (event_id, community_id)`.

### `public.extraction_runs` (`001`)
- `id` (`uuid` PK `DEFAULT gen_random_uuid()`), `event_id` (`uuid` `REFERENCES public.events(id) ON DELETE SET NULL`), `source_url` (`text` `NOT NULL`), `source_platform` (`text`), `status` (`text` `NOT NULL`), `extracted_data` (`jsonb` `NOT NULL` `DEFAULT '{}'::jsonb`), `missing_fields` (`text[]` `NOT NULL` `DEFAULT '{}'`), `error_message` (`text`), `created_by` (`uuid` `REFERENCES auth.users(id) ON DELETE SET NULL`), `created_at` (`timestamptz` `NOT NULL` `DEFAULT now()`).

### `public.audit_logs` (`001`)
- `id` (`uuid` PK `DEFAULT gen_random_uuid()`), `event_id` (`uuid` `REFERENCES public.events(id) ON DELETE SET NULL`), `actor_id` (`uuid` `REFERENCES auth.users(id) ON DELETE SET NULL`), `action` (`text` `NOT NULL`), `changes` (`jsonb` `NOT NULL` `DEFAULT '{}'::jsonb`), `created_at` (`timestamptz` `NOT NULL` `DEFAULT now()`).

### `public.report_deliveries` (`002`)
- `report_id` (`text` PK), `report_period` (`text` `NOT NULL`), `report_type` (`text` `NOT NULL` `CHECK (report_type in ('monthly', 'manual'))`), `status` (`text` `NOT NULL` `CHECK (status in ('sending', 'delivered', 'failed'))`), `attempt_count` (`integer` `NOT NULL` `DEFAULT 0` `CHECK (attempt_count >= 0)`), `next_attempt_at` (`timestamptz` `NOT NULL` `DEFAULT now()`), `claimed_at` (`timestamptz`), `delivered_at` (`timestamptz`), `last_error` (`text`), `created_at` (`timestamptz` `NOT NULL` `DEFAULT now()`), `updated_at` (`timestamptz` `NOT NULL` `DEFAULT now()`).
- **Index**: `report_deliveries_recent_idx (created_at desc)`.

### `public.monthly_report_schedule` (`002`)
- `singleton` (`boolean` PK `DEFAULT true` `CHECK (singleton)`), `next_period` (`date` `NOT NULL`).

### `public.event_changes` (`006`)
- `id` (`uuid` PK `DEFAULT gen_random_uuid()`), `event_id` (`uuid` `NOT NULL` `REFERENCES public.events(id) ON DELETE CASCADE`), `field` (`text` `NOT NULL`), `old_value` (`text`), `new_value` (`text`), `source` (`text` `NOT NULL` `DEFAULT 'firecrawl'`), `created_at` (`timestamptz` `NOT NULL` `DEFAULT now()`).
- **Index**: `event_changes_event_created_idx (event_id, created_at desc)`.

### `public.firecrawl_usage_daily` (`006`)
- `usage_date` (`date` PK), `calls_count` (`integer` `NOT NULL` `DEFAULT 0` `CHECK (calls_count >= 0)`), `success_count` (`integer` `NOT NULL` `DEFAULT 0` `CHECK (success_count >= 0)`), `failure_count` (`integer` `NOT NULL` `DEFAULT 0` `CHECK (failure_count >= 0)`), `updated_at` (`timestamptz` `NOT NULL` `DEFAULT now()`).

### `public.collaborations` (`008`, `009`, `011`)
- `id` (`uuid` PK `DEFAULT gen_random_uuid()`), `community_name` (`text` `NOT NULL`), `event_name` (`text` `NOT NULL`), `event_date` (`date` `NULL`), `event_end_date` (`date` `NULL`), `date_label` (`text` `NULL`), `post_url` (`text` `NULL`), `image_url` (`text` `NULL`), `sort_order` (`int` `NOT NULL` `DEFAULT 0`), `is_published` (`boolean` `NOT NULL` `DEFAULT true`), `created_at` (`timestamptz` `NOT NULL` `DEFAULT now()`), `updated_at` (`timestamptz` `NOT NULL` `DEFAULT now()`).
- **Constraint**: `collaborations_event_end_after_start`. **Indexes**: `idx_collaborations_published_sort`, `idx_collaborations_published_sort_order`.

### `public.venues` (`010`, `013`)
- `id` (`uuid` PK `DEFAULT gen_random_uuid()`), `name` (`text` `NOT NULL`), `address` (`text` `NULL`), `city` (`text` `NULL` `DEFAULT 'Hyderabad'`), `maps_url` (`text` `NULL`), `aliases` (`text[]` `NOT NULL` `DEFAULT '{}'`), `area` (`text` `NULL`), `capacity` (`integer` `NULL` `CHECK (capacity is null or capacity >= 0)`), `venue_type` (`text` `NULL` `CHECK (venue_type in ('coworking', 'tech_park', 'office', 'auditorium', 'conference_hall', 'university', 'cafe_lounge', 'hotel', 'other'))`), `cost_type` (`text` `NULL` `CHECK (cost_type in ('free', 'paid', 'sponsored'))`), `amenities` (`text[]` `NULL` `CHECK (amenities <@ array['projector', 'wifi', 'mic', 'parking']::text[])`), `created_at` (`timestamptz` `NOT NULL` `DEFAULT now()`), `updated_at` (`timestamptz` `NOT NULL` `DEFAULT now()`).
- **Indexes**: `venues_name_lower_unique_idx` (`UNIQUE`), `venues_aliases_gin_idx` (`GIN`), `venues_area_lower_idx`, `venues_capacity_idx`, `venues_venue_type_idx`, `venues_cost_type_idx`, `venues_amenities_gin_idx` (`GIN`).

### `public.sponsors` (`014`)
- `id` (`uuid` PK `DEFAULT gen_random_uuid()`), `name` (`text` `NOT NULL`), `website` (`text` `NULL`), `industry` (`text` `NULL`), `logo_path` (`text` `NULL`), `created_at` (`timestamptz` `NOT NULL` `DEFAULT now()`), `updated_at` (`timestamptz` `NOT NULL` `DEFAULT now()`).
- **Indexes**: `sponsors_name_lower_unique_idx` (`UNIQUE`), `sponsors_industry_lower_idx`.

### `public.sponsorships` (`014`)
- `id` (`uuid` PK `DEFAULT gen_random_uuid()`), `sponsor_id` (`uuid` `NOT NULL` `REFERENCES public.sponsors(id) ON DELETE CASCADE`), `event_id` (`uuid` `NULL` `REFERENCES public.events(id) ON DELETE SET NULL`), `event_name` (`text` `NOT NULL` `CHECK (length(trim(event_name)) > 0)`), `event_date` (`date` `NULL`), `venue_id` (`uuid` `NULL` `REFERENCES public.venues(id) ON DELETE SET NULL`), `community_id` (`uuid` `NULL` `REFERENCES public.communities(id) ON DELETE SET NULL`), `created_at` (`timestamptz` `NOT NULL` `DEFAULT now()`).
- **Indexes**: `sponsorships_sponsor_event_unique_idx` (`UNIQUE`), `sponsorships_sponsor_legacy_event_unique_idx` (`UNIQUE`), `sponsorships_sponsor_id_idx`, `sponsorships_event_id_idx`, `sponsorships_venue_id_idx`, `sponsorships_community_id_idx`.

### `public.organiser_accounts` (`015`)
- `id` (`uuid` PK `DEFAULT gen_random_uuid()`), `community_id` (`uuid` `NOT NULL` `REFERENCES public.communities(id) ON DELETE CASCADE`), `username` (`text` `NOT NULL` `CHECK (length(trim(username)) >= 3 and length(trim(username)) <= 64)`), `password_hash` (`text` `NOT NULL`), `is_active` (`boolean` `NOT NULL` `DEFAULT true`), `token_version` (`integer` `NOT NULL` `DEFAULT 1` `CHECK (token_version >= 1)`), `last_login_at` (`timestamptz` `NULL`), `created_at` (`timestamptz` `NOT NULL` `DEFAULT now()`), `updated_at` (`timestamptz` `NOT NULL` `DEFAULT now()`).
- **Indexes**: `organiser_accounts_username_lower_unique_idx` (`UNIQUE`), `organiser_accounts_community_id_idx`.

### `public.event_attendance` (`016`)
- `event_id` (`uuid` PK `REFERENCES public.events(id) ON DELETE CASCADE`), `actual_attendance` (`integer` `NULL` `CHECK (actual_attendance is null or actual_attendance >= 0)`), `registrations_count` (`integer` `NULL` `CHECK (registrations_count is null or registrations_count >= 0)`), `updated_at` (`timestamptz` `NOT NULL` `DEFAULT now()`), `updated_by` (`uuid` `NULL`).

---

## 3. RLS Policies, Grants, Views & Storage Buckets

### RLS Policies & Grants
All tables have Row Level Security (RLS) enabled.
- `public.profiles`: Policy `"Owners can read own profile"` (`FOR SELECT`: `auth.uid() = id`).
- `public.events`: Policy `"Public can read published events"` (`FOR SELECT`: `status = 'published' and deleted_at is null`). `insert, update, delete` revoked from `anon, authenticated` (`006`).
- `public.communities`: Policy `"Public can read communities"` (`FOR SELECT`: `true`).
- `public.event_communities`: Policy `"Published event community links are public"` (`FOR SELECT`: `exists (select 1 from public.events e where e.id = event_id and e.status = 'published' and e.deleted_at is null)`).
- `public.collaborations`: Policy `"Public can read published collaborations"` (`FOR SELECT`: `is_published = true`).
- `public.venues`: Policy `"Public can read venues"` (`FOR SELECT`: `true`).
- `public.extraction_runs`, `public.audit_logs`, `public.sponsors`, `public.sponsorships`, `public.organiser_accounts`, `public.event_attendance`: RLS enabled, no `anon`/`authenticated` policies.
- `public.report_deliveries`, `public.monthly_report_schedule`, `public.event_changes`, `public.firecrawl_usage_daily`: RLS enabled, `REVOKE ALL` from `anon, authenticated`.

### Views
- **`public.public_events`** (`with (security_barrier = true)`, latest in `005`):
  - **Filter**: `where status = 'published' and deleted_at is null` on `public.events`.
  - **Grants**: `GRANT SELECT ON public.public_events TO anon, authenticated`.
- **`public.sponsor_summary`** (`with (security_invoker = true)`, `014`):
  - **Filter**: Aggregates `past_sponsorships` per `public.sponsors` row where `s.event_id is null and (s.event_date is null or s.event_date < (now() at time zone 'Asia/Kolkata')::date)` OR `s.event_id is not null and e.deleted_at is null and e.status = 'published' and coalesce(lower(trim(e.registration_status)), '') <> 'cancelled' and e.start_date < (now() at time zone 'Asia/Kolkata')::date`.
  - **Grants**: `REVOKE ALL ON public.sponsor_summary FROM public, anon, authenticated`.

### Storage Buckets (`storage.objects`)
- `community-logos` (512 KB, WebP), `event-images` (10 MB, WebP), `collaboration-images` (1 MB, WebP), `public-data` (5 MB, JSON): Public `SELECT` policy (`bucket_id = '<bucket>'`).
- `sponsor-logos` (200 KB, PNG/JPEG/WebP): Public bucket, intentionally no `storage.objects` `SELECT` policy so files cannot be listed.

---

## 4. Relationships (ER Diagram)

```mermaid
erDiagram
    COMMUNITIES ||--o{ EVENTS : "hosts"
    COMMUNITIES ||--o{ ORGANISER_ACCOUNTS : "has"
    COMMUNITIES ||--o{ SPONSORSHIPS : "associated"
    VENUES ||--o{ EVENTS : "hosts"
    VENUES ||--o{ SPONSORSHIPS : "associated"
    EVENTS ||--o{ EVENT_COMMUNITIES : "linked"
    COMMUNITIES ||--o{ EVENT_COMMUNITIES : "linked"
    EVENTS ||--o{ EXTRACTION_RUNS : "tracked"
    EVENTS ||--o{ AUDIT_LOGS : "audited"
    EVENTS ||--o{ EVENT_CHANGES : "diffed"
    EVENTS ||--o| EVENT_ATTENDANCE : "records"
    EVENTS ||--o{ SPONSORSHIPS : "sponsored_by"
    SPONSORS ||--o{ SPONSORSHIPS : "funds"
```

---

## 5. PostgreSQL RPC Functions (`SECURITY DEFINER`, `service_role` only)

All 7 functions are `SECURITY DEFINER` with `SET search_path = public, pg_temp`, revoked from `public, anon, authenticated`, and granted `EXECUTE` only to `service_role`.
1. `public.soft_delete_event(p_event_id uuid, p_actor_id uuid, p_now timestamptz default now())` → `setof public.events`: Sets `deleted_at = p_now`, logs `'soft_deleted'` in `audit_logs`.
2. `public.restore_event(p_event_id uuid, p_actor_id uuid, p_now timestamptz default now())` → `setof public.events`: Clears `deleted_at` if within 30 days, logs `'restored'` in `audit_logs`.
3. `public.permanently_delete_event(p_event_id uuid, p_actor_id uuid, p_now timestamptz default now())` → `boolean`: Hard-deletes soft-deleted event, logs `'permanently_deleted'`.
4. `public.purge_expired_events(p_now timestamptz default now())` → `integer`: Hard-deletes events soft-deleted >30 days ago (`FOR UPDATE SKIP LOCKED`), logs `'retention_purged'`.
5. `public.claim_report_delivery(p_report_id text, p_report_period text, p_report_type text, p_now timestamptz default now())` → `setof public.report_deliveries`: Atomically claims a `'monthly'` or `'manual'` report delivery.
6. `public.finish_report_delivery(p_report_id text, p_success boolean, p_error text default null, p_retry_seconds integer default 86400, p_now timestamptz default now())` → `void`: Marks delivery `'delivered'` or `'failed'` and advances `monthly_report_schedule.next_period` on monthly success.
7. `public.record_firecrawl_usage(p_usage_date date, p_success boolean default true)` → `public.firecrawl_usage_daily`: Atomically upserts daily Firecrawl call counters.

---

## 6. Table-by-Table Backend Read/Write Map

- **`events`**: Read by `app.js`, `routes/admin.js`, `routes/communities.js`, `routes/events.js`, `scripts/migrateEvent*.js`, `services/duplicateDetection.js`, `services/eventRefreshService.js`, `services/monthlyReports.js`, `services/organiserDataService.js`, `services/publicSnapshot.js`, `services/sponsorService.js`, `services/venueService.js`. Written by `routes/admin.js`, `scripts/backfillVenues.js`, `scripts/migrateEvent*.js`, `services/eventRefreshService.js`.
- **`communities`**: Read by `routes/admin.js`, `routes/communities.js`, `routes/events.js`, `routes/organiser.js`, `scripts/migrateEventCommunities.js`, `scripts/seedCommunities.js`, `services/communityService.js`, `services/organiserDataService.js`, `services/publicSnapshot.js`, `services/sponsorService.js`. Written by `routes/admin.js`, `scripts/seedCommunities.js`.
- **`venues`**: Read by `routes/admin.js`, `scripts/backfillVenues.js`, `services/eventRefreshService.js`, `services/organiserDataService.js`, `services/sponsorService.js`, `services/venueService.js`. Written by `routes/admin.js`, `scripts/backfillVenues.js`.
- **`collaborations`**: Read by `routes/admin.js`, `routes/collaborations.js`, `services/collaborationDefaults.js`, `services/publicSnapshot.js`. Written by `routes/admin.js`, `services/collaborationDefaults.js`.
- **`sponsors`**: Read by `routes/admin.js`, `services/organiserDataService.js`, `services/sponsorService.js`. Written by `routes/admin.js`, `services/sponsorService.js`.
- **`sponsor_summary`** (view): Read by `services/sponsorService.js`.
- **`sponsorships`**: Read by `services/organiserDataService.js`, `services/sponsorService.js`. Written by `routes/admin.js`, `services/sponsorService.js`.
- **`event_attendance`**: Read & written (upsert) by `routes/admin.js`.
- **`event_changes`**: Read by `routes/admin.js`. Written by `services/eventRefreshService.js`.
- **`event_communities`**: Read by `services/organiserDataService.js`. Written by `services/communityService.js`.
- **`organiser_accounts`**: Read by `middleware/requireOrganiser.js`, `routes/admin.js`, `routes/organiser.js`. Written by `routes/admin.js`, `routes/organiser.js`.
- **`profiles`**: Read by `middleware/requireOwner.js`, `routes/auth.js`.
- **`extraction_runs`**: Written by `services/failedImport.js`.
- **`firecrawl_usage_daily`**: Read by `routes/admin.js`, `services/eventRefreshService.js`. Written by `services/firecrawlService.js` (`.rpc('record_firecrawl_usage')`).
- **`monthly_report_schedule`**: Read by `routes/admin.js`, `services/monthlyReports.js`.
- **`report_deliveries`**: Read by `routes/admin.js`. Written by `services/monthlyReports.js` (`.rpc('claim_report_delivery')`, `.rpc('finish_report_delivery')`).

---

## 7. Migrations & Seed Data

Apply migrations in `database/migrations/` in numerical order (`001` through `016`):
`001_initial_schema.sql`, `002_recovery_and_reporting.sql`, `003_repair_event_recovery.sql`, `004_communities.sql`, `005_event_images.sql`, `006_firecrawl_auto_refresh.sql`, `007_community_audience_type.sql`, `008_collaborations.sql`, `009_collaboration_end_date.sql`, `010_venues.sql`, `011_indexes.sql`, `012_public_data_bucket.sql`, `013_venue_filters.sql`, `014_sponsors.sql`, `015_organiser_accounts.sql`, `016_event_attendance.sql`.
- **Seed Data**: `database/seeds/hyderabad-communities.json` (48 Hyderabad tech/student communities).
- **Cross-references**: See [BACKEND.md](BACKEND.md) and [FRONTEND.md](FRONTEND.md).

---

## 8. Known Issues / TODOs / Incomplete Features

- No `TODO` or `FIXME` markers were found in `database/migrations/`.
- `docs/LINEAR-DESIGN-LICENSE.md` in the legacy docs was an empty (0-byte) file.
