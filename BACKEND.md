# Backend Documentation (`the-orbit-backend`)

## 1. Project Overview & Tech Stack

**The Orbit** is a weekend-first Hyderabad tech & community event discovery platform. All event dates and times are grounded in `Asia/Kolkata` (IST). The backend is a Node.js ESM (`"type": "module"`) REST API built with Express that serves public event/community/collaboration data, manages an authenticated Owner Admin workspace, provides a read-only Organiser Portal, imports/refreshes event pages via Cheerio/Gemini/Firecrawl, generates public JSON snapshots, exports `.xlsx` workbooks, and delivers monthly email reports.

- **Runtime**: Node.js 20+ (ESM)
- **Framework**: `express` `^4.21.2`
- **Database & Auth**: `@supabase/supabase-js` `^2.57.4` (see [DATABASE.md](DATABASE.md))
- **Validation**: `zod` `^3.24.1`
- **Security & Middleware**: `helmet` `^8.0.0`, `cors` `^2.8.5`, `compression` `^1.8.2`, `express-rate-limit` `^7.5.0`, `express-slow-down` `^3.1.1`, `ipaddr.js` `^2.2.0`
- **AI & Scraping**: `@google/genai` `^2.30.0`, `cheerio` `^1.1.2`, Firecrawl API (via `fetch`)
- **Media & Exports**: `sharp` `^0.35.6`, `exceljs` `^4.4.0`, `nodemailer` `^10.1.1`
- **Env & Dev/Load Testing**: `dotenv` `^16.4.7`, `autocannon` `^9.0.0` (devDependency)

### How to Run, Build & Test
All commands run from `backend/`:
- **Dev server**: `npm run dev` (`node --watch src/server.js`)
- **Production start**: `npm start` (`node src/server.js`) — no build step required (plain ESM JavaScript)
- **Unit tests**: `npm test` (`node --test`)
- **Scheduled jobs**: `npm run jobs:run` (30-day expired event cleanup & monthly email reports), `npm run jobs:refresh` (supports `--dry-run`, `--cached`, `--force`)
- **Maintenance & Seed Scripts**: `seed:communities`, `seed:collaborations`, `backfill:venues`, `migrate:event-communities`, `migrate:event-banners`, `migrate:event-images`, `build:snapshot`, `loadtest`

---

## 2. Folder Structure

- `backend/src/server.js`: HTTP server entry point; configures `requestTimeout` (65s), `headersTimeout` (20s), `keepAliveTimeout` (65s), graceful shutdown (`SIGTERM`/`SIGINT`), and `unhandledRejection`/`uncaughtException` handlers.
- `backend/src/app.js`: Express app factory (`createApp()`), global middleware stack, `/api/health`, in-flight request cap, route mounting, and global error handler.
- `backend/src/config/`: `timezone.js` (`Asia/Kolkata` helpers), `genericVenues.js` (TBA/generic venue matching), `venueOptions.js` (allowed venue types, cost types, amenities).
- `backend/src/middleware/`: `security.js` (`parseTrustProxy`, `resolveAllowedOrigins`, `createSecurityLimiters`, `whenQueryHasSearch`, `requestTimeoutMiddleware`, login lockout), `requireOwner.js` (Supabase JWT + `profiles.role === 'owner'` + `OWNER_EMAIL` + token revocation), `requireOrganiser.js` (HMAC-signed HTTP-only cookie).
- `backend/src/routes/`: `auth.js`, `organiser.js`, `events.js`, `communities.js`, `collaborations.js`, `admin.js`, `cron.js`.
- `backend/src/jobs/`: `refreshEvents.js`, `runScheduledTasks.js`.
- `backend/src/scripts/`: One-off CLI scripts for seeding, backfilling, image/banner migration, snapshot building, and load testing.
- `backend/src/services/`: Business logic (Supabase client, caching, snapshots, circuit breakers, structured logging, token revocation, organiser auth/data, Firecrawl, Gemini research, event extraction/refresh/retention/validation/workbook/images, banner selection, community/venue/sponsor/collaboration services, duplicate/import detection, job locking, SSRF-safe fetch).
- `backend/src/utils/`: `asyncHandler.js`, `httpError.js`, `publicSanitizer.js`, `requestContext.js`, `collaborationMigration.js`.

---

## 3. Architecture, Security & Operational Rules

```mermaid
flowchart TD
    Req["Incoming HTTP Request"] --> Ctx["requestContextMiddleware"]
    Ctx --> CORS["corsMiddleware (Origin Allowlist)"]
    CORS --> Comp["compression() + helmet() + Permissions-Policy"]
    Comp --> Timeout["requestTimeoutMiddleware()"]
    Timeout --> Health{"GET /api/health?"}
    Health -- Yes --> HealthRes["Return Health / Deep DB / Verbose Stats"]
    Health -- No --> InFlight{"In-flight > 50?"}
    InFlight -- Yes --> E503["503 Service Unavailable (Retry-After: 5)"]
    InFlight -- No --> MemCheck["clearCachesIfMemoryHigh()"]
    MemCheck --> BodyParser["express.json (100kb; skipped for 1-3mb upload routes)"]
    BodyParser --> Limiter["Tiered Rate Limiter + SlowDown"]
    Limiter --> Auth{"Auth Middleware\n(requireOwner / requireOrganiser / requireCronSecret)"}
    Auth --> Handler["Route Handler -> Service Layer -> Supabase"]
    Handler --> ErrHandler["Global Error Handler (CORS 403, 413, 400, 4xx, 500)"]
```

- **GitHub `CRON_SECRET` Setup**: In GitHub repo **Settings → Secrets and variables → Actions**, create `CRON_SECRET` matching `CRON_SECRET` in Render. `.github/workflows/daily-refresh.yml` runs daily at 06:00 IST (00:30 UTC), wakes `GET /api/health?deep=1` (up to 6 attempts), and triggers `POST /api/cron/refresh-events` with `x-cron-secret`.
- **Refresh Rules**: Firecrawl is called only in (1) Admin Import (`POST /api/admin/import`, falling back to `extractEvent.js`), (2) Admin Refresh (`POST /api/admin/events/:id/refresh`), and (3) Daily refresh job (once per 24h with a 22h `last_checked_at` dedupe, only for upcoming events within the next 14 days). Respects `FIRECRAWL_MIN_DELAY_MS` (floor `2500`, default `3000`) and `FIRECRAWL_DAILY_BUDGET` (default `300` per IST day). `reconcileFirecrawlDatesWithJsonLd` in `firecrawlService.js` always prefers page JSON-LD `startDate`/`endDate`, falls back to `__NEXT_DATA__` `start_at`/`end_at` (`extractNextDataDatesFromHtml` in `extractEvent.js`), and flags `needs_review = true` when neither source has a date.
- **Venue Enrichment Agent CLI**: `src/services/venueEnrichmentAgent.js` and `src/scripts/enrichVenues.js` provide a resumable dry-run/apply script (`--limit`, `--progress`, `--report`, `--backup`, `--apply`, `--approve-all-high`, `--approve`) reusing `venueOptions.js`, `safeFetch.js`, and `geminiResearch.js` with strict Zod validation and non-overwriting guardrails.
- **Importer Security Limits**: `safeFetch.js` allows HTTP(S) only, rejects private/reserved IPs (`ipaddr.js`), pins requests to validated DNS addresses, revalidates every redirect, caps redirects/DNS/request time/response size, and never forwards cookies or credentials. Does not execute source scripts or bypass logins/CAPTCHAs/paywalls. Optional Gemini (`gemini-3.8-flash`) output is schema-validated and values without page/grounding evidence are ignored.
- **Export Escaping**: `eventWorkbook.js` generates `.xlsx` workbooks (events + speaker, sponsor, agenda sheets when present) and escapes text cells beginning with formula characters.
- **Troubleshooting**:
  - *Supabase paused (503 / deep health fail)*: Restore project in Supabase dashboard and verify `/api/health?deep=1` (circuit breaker closes after one successful probe once 5 minutes elapse).

---

## 4. Public, Auth, Organiser & Cron Endpoints

### Health & Cron
- `GET /api/health` (`src/app.js`) — Public; optional `?deep=1` / `?verbose=1`.
- `POST /api/cron/refresh-events` (`src/routes/cron.js`) — `requireCronSecret`; returns `200`/`202` or `409` if already running.

### Auth (`/api/auth`, `src/routes/auth.js`)
- `POST /api/auth/login` — Body `loginSchema` (`email`, `password`). Verifies `profiles.role === 'owner'` and `OWNER_EMAIL`.
- `POST /api/auth/logout` — Revokes Bearer token locally and calls `supabase.auth.admin.signOut`.

### Organiser Portal (`/api/organiser`, `src/routes/organiser.js`)
All non-GET/HEAD/OPTIONS requests enforce CSRF Origin/Referer checks. Non-GET/HEAD on read endpoints return `405 { error: { message: 'Organiser routes are read-only.' } }`.
- `POST /api/organiser/login` — `200 { data: { id, username, community_id } }` (sets HTTP-only cookie); `400`/`401`/`403`/`503` `{ error: { message } }`; `429 { error: { message, retry_after_seconds } }`.
- `POST /api/organiser/logout` — `200 { data: { logged_out: true } }`.
- `GET /api/organiser/me` — `200 { data: { id, username, community_id, community_name, community_slug, community_logo_url } }`.
- `GET /api/organiser/dashboard` — `200 { data: <getOrganiserDashboard> }`.
- `GET /api/organiser/venues` — `200 { data: SerializedOrganiserVenue[], pagination }` | `400`.
- `GET /api/organiser/events` — `200 { data: <listOrganiserUpcomingEvents> }`.
- `GET /api/organiser/sponsors` — `200` returns `getCommunityPastSponsors(...)` directly (not wrapped in `{ data }`).

### Public Read Endpoints
- `GET /api/events/weekends` (`src/routes/events.js`) — Query `rangeSchema` (`start`, `end`). `200 { data: SerializedPublicEvent[] }` | `400 { error: { message } }`.
- `GET /api/events/:slug` (`src/routes/events.js`) — `200 { data: SerializedPublicEvent }` | `400`/`404`.
- `GET /api/communities` (`src/routes/communities.js`) — `200 { data: SerializedPublicCommunity[] }` | `400`.
- `GET /api/communities/:slug` (`src/routes/communities.js`) — `200 { data: { ...SerializedPublicCommunity, events: SerializedPublicEvent[] } }` | `400`/`404`.
- `GET /api/collaborations` (`src/routes/collaborations.js`) — `200 { collaborations: Array<{ id, community_name, event_name, event_date, event_end_date, date_label, post_url, image_url, sort_order }> }` | `500`.

---

## 5. Admin Endpoints (`/api/admin`, `src/routes/admin.js`)

All `/api/admin` routes require `requireOwner`, set `Cache-Control: private, no-store`, and for `POST`/`PATCH`/`PUT`/`DELETE` with `2xx`/`3xx` responses, call `invalidatePublicCache()` and `scheduleSnapshotRebuild()` (except `/snapshot/rebuild`). `:id` params are validated as UUID (`400`).

- **Import & Duplicate Check**:
  - `POST /api/admin/import` — Body `{ url, update_existing?, allow_duplicate? }`. `200` `{ data: { duplicate, duplicates, research } }` or `{ data: { ...result, duplicate, duplicates, community_match, venue_match } }`. `400`/`404`/`500`. Services: `duplicateDetection.js`, `firecrawlService.js`, `extractEvent.js`, `eventImageService.js`, `failedImport.js`, `communityMatching.js`, `venueMatching.js`.
  - `POST /api/admin/events/check-duplicates` — Body `duplicateCheckSchema`. `200 { data: { duplicates } }` | `400`. Service: `duplicateDetection.js`.
- **Dashboard & Events**:
  - `GET /api/admin/dashboard` — `200 { data: { total, published, drafts, needs_verification, upcoming_weekend, needs_attention: { upcoming_no_venue, needs_review, upcoming_drafts, refresh_failing, unmatched_venues } } }` (uses `indiaToday()` in `Asia/Kolkata` and `computeNeedsAttentionCounts` in `adminListing.js`).
  - `GET /api/admin/events` — Query `page`, `page_size`, `status`, `search`, `sort` (`upcoming`, `date_desc`, `date_asc`, `created`, `updated`, `name_asc`, `name_desc`, `organiser_asc`; legacy `date`/`name` with `direction`), `when` (`upcoming`, `weekend`, `next_30_days`, `past` in `Asia/Kolkata`), `date`, `needs_review`, `missing_venue`, `refresh_failing`. `200 { data: { events, total, page, page_size, counts: { all, published, draft, needs_review, deleted } } }` | `400`. Service: `adminListing.js`.
  - `GET /api/admin/events/deleted` — Query `page`, `page_size`, `search`. `200 { data: { events, total, page, page_size } }` | `400`.
  - `GET /api/admin/events/:id` — `200 { data: { ...event, actual_attendance, registrations_count } }` | `400`/`404`.
  - `PUT /api/admin/events/:id/attendance` — Body `eventAttendanceSchema`. `200 { data: { event_id, actual_attendance, registrations_count, updated_at } }` | `400`/`404`.
  - `POST /api/admin/events` — Body `eventSchema` + `allow_duplicate?`. `201 { data: event }` | `400`/`422`/`409`.
  - `PATCH /api/admin/events/:id` — Body `eventSchema.partial()` + `unlock_fields?`. `200 { data: event }` | `400`/`404`/`422`.
  - `GET /api/admin/events/:id/changes` — `200 { data: { changes } }` | `400`.
  - `POST /api/admin/events/:id/refresh` — `200 { data: result }` | `400`/`404` (`refreshSingleEvent`).
  - `POST /api/admin/events/:id/banner/refetch` — Body `{ url? }`. `200 { data: event }` | `400`/`404`.
  - `POST /api/admin/events/:id/banner/upload` — Raw binary body. `200 { data: event }` | `404`.
  - `POST /api/admin/events/:id/publish` & `unpublish` — `200 { data: event }` | `404`/`422`/`409`.
  - `DELETE /api/admin/events/:id`, `POST /api/admin/events/:id/restore`, `DELETE /api/admin/events/:id/permanent` — RPCs `soft_delete_event`, `restore_event`, `permanently_delete_event`.
- **Export, Usage, Snapshot, Integrations & Reports**:
  - `GET /api/admin/export/events.xlsx` (`monthlyReports.js`, `eventWorkbook.js`), `GET /api/admin/usage`, `POST /api/admin/snapshot/rebuild` (`publicSnapshot.js`), `GET /api/admin/settings/integrations` (`monthlyReports.js`, `geminiResearch.js`, `adminListing.js`), `POST /api/admin/reports/send` (`monthlyReports.js`).
- **Communities, Venues, Collaborations, Sponsors & Organisers**:
  - Communities: `GET /communities` (query: `search`, `filter` = `all`|`incomplete`|`complete`|`no_type`, `audience_type` = `student`|`professional`|`not_set`, `sort` = `name_asc`|`name_desc`|`created`|`updated`, `page`, `page_size`; returns `{ communities, total, page, page_size, counts: { total, incomplete, complete, no_type } }`), `POST /communities/logo` (1MB), `POST /communities`, `PATCH /communities/:id`, `DELETE /communities/:id`.
  - Venues: `GET /venues`, `GET /venues/unmatched` (`getUnmatchedVenueGroups` powered by `venueAssistant.js`: returns `classification`, `score`, `evidence[]`, `grouped_variants[]`, `action_type`, `action_label`, `suggestion`; CLI dry-run: `npm run assistant:venues`), `POST /venues/mark-tba`, `POST /venues/merge`, `POST /venues`, `GET /venues/:id/events`, `POST /venues/:id/link`, `PATCH /venues/:id`, `DELETE /venues/:id`.
  - Collaborations: `GET /collaborations`, `POST /collaborations/import-defaults`, `POST /collaborations/image` (1.5MB), `POST /collaborations`, `PATCH /collaborations/:id`, `DELETE /collaborations/:id`.
  - Sponsors: `GET /sponsors`, `POST /sponsors/logo` (3MB), `GET /sponsors/import-preview`, `POST /sponsors/import`, `GET /sponsors/:id`, `POST /sponsors`, `PATCH /sponsors/:id`, `DELETE /sponsors/:id`, `POST /sponsors/:id/sponsorships`, `DELETE /sponsorships/:id`.
  - Organisers: `GET /organisers`, `POST /organisers`, `POST /organisers/:id/reset-password`, `PATCH /organisers/:id/status`.

---

## 6. Zod Validation Schemas

- **`rangeSchema`** (`routes/events.js`): `start`, `end` (`string`, `YYYY-MM-DD`, required).
- **`loginSchema`** (`routes/auth.js`): `email` (`string`, email, max 254, required), `password` (`string`, 1..256, required).
- **`loginSchema`** (`routes/organiser.js`): `username` (`string`, 1..64, required), `password` (`string`, 1..256, required).
- **`duplicateCheckSchema`** (`routes/admin.js`): `name` (`<=240`), `start_date` (`date|''`), `start_time` (`<=16`), `organizer_name` (`<=500`), `source_url` (`<=2048`), `exclude_id` (`uuid`) — all nullable/optional.
- **`collaborationSchema` / `collaborationUpdateSchema`** (`routes/admin.js`): `community_name` (`1..160`, req on create), `event_name` (`1..200`, req on create), `event_date`, `event_end_date` (`YYYY-MM-DD`, `>= event_date`), `date_label` (`<=80`), `post_url` (`https?://`, `<=2048`), `image_url` (`https?://` or `/`, `<=2048`), `sort_order` (`int 0..10000`), `is_published` (`boolean`).
- **`eventSchema`** (`services/eventValidation.js`): `name` (`1..240`, req), `slug` (`1..240`, lowercase-hyphen, req), `tags` (`string[] <=100`, max 100), `start_at`/`end_at`/`registration_deadline`/`extracted_at`/`last_*` (ISO datetime), `start_date`/`end_date` (`date`), `start_time`/`end_time` (`HH:MM`), `timezone` (`<=120`), `venue_id`/`community_id` (`uuid`), `*_url` (`http/https`, no creds), `sponsors`/`speakers` (`entrySchema[] <=100`), `agenda_items` (`entrySchema[] <=150`), `registration_amount` (`number >=0`), `registration_currency` (`'INR'`), `image_color` (`#RRGGBB`), `image_width`/`image_height` (`int >0`), `refresh_fail_count` (`int >=0`), `status` (`draft|published|archived`).
- **`venueSchema` / `venueUpdateSchema`** (`services/venueService.js`): `name` (`1..200`, req on create), `address` (`<=600`), `city` (`<=120`, default `'Hyderabad'`), `maps_url` (`http/https <=2048`), `aliases` (`string[] <=200`, max 100), `capacity` (`int 0..1000000`), `venue_type` (`enum`), `cost_type` (`enum`).
- **`venueLinkSchema` / `venueMergeSchema`** (`services/venueService.js`): `venue_names` (`<=100`), `event_ids` (`uuid[] <=500`); `source_ids` (`uuid[] 1..50`), `target_id` (`uuid`).
- **`sponsorSchema` / `sponsorshipSchema`** (`services/sponsorService.js`): `name` (`1..200`, req), `website`/`logo_path` (`http/https <=2048`), `industry` (`<=120`); `event_id` (`uuid`), `event_name` (`1..240`), `event_date` (`YYYY-MM-DD`), `venue_id`/`community_id` (`uuid`).
- **`communitySchema`** (`services/communityService.js`): `name` (`1..160`, req), `website`/`logo_url` (`http/https <=2048`), `audience_type` (`student|professional`).
- **`eventAttendanceSchema`** (`services/organiserDataService.js`): `actual_attendance`, `registrations_count` (`int 0..1000000`, nullable/optional).

---

## 7. Environment Variables & Known Issues

- **Env Vars (names only)**: `PORT`, `FRONTEND_ORIGIN`, `ALLOWED_ORIGINS`, `TRUST_PROXY`, `REQUEST_TIMEOUT_MS`, `SERVER_REQUEST_TIMEOUT_MS`, `SHUTDOWN_TIMEOUT_MS`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OWNER_EMAIL`, `BOOTSTRAP_SECRET`, `ORGANISER_SESSION_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_ENABLE_SEARCH`, `FIRECRAWL_API_KEY`, `FIRECRAWL_MIN_DELAY_MS`, `FIRECRAWL_DAILY_BUDGET`, `CRON_SECRET`, `EMAIL_FROM`, `REPORT_RECIPIENT_EMAIL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `WEB3FORMS_ACCESS_KEY`.
- **Known Issues**: No `TODO`/`FIXME` comments in `backend/src/**/*.js`. `backend/.env.example` contains a non-empty `WEB3FORMS_ACCESS_KEY` value. No Dockerfile/docker-compose exists.
