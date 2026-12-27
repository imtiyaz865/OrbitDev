# Frontend Documentation (`the-orbit-frontend`)

## 1. Tech Stack & Build Setup

- **Framework**: `react` `^18.3.1`, `react-dom` `^18.3.1`, `react-router-dom` `^7.18.4`
- **Build Tool**: `vite` `^6.0.5` (`@vitejs/plugin-react` `^4.3.4`)
- **Styling**: `tailwindcss` `^4.3.3` (`@tailwindcss/vite` `^4.3.3`) + custom CSS variables
- **Animations & Icons**: `gsap` `^3.15.1`, `@gsap/react` `^2.1.2`, `lucide-react` `^0.468.0`
- **Data, Auth & Utilities**: `@supabase/supabase-js` `^2.57.4`, `date-fns` `^4.1.0`, `react-toastify` `^11.2.0`

### How to Run, Build & Test
All commands run from `frontend/`:
- **Dev server**: `npm run dev` (Vite on port `5173`; proxies `/api` to `VITE_API_PROXY_TARGET` or `http://localhost:4000`)
- **Production build**: `npm run build` (targets `es2020`, `cssCodeSplit: true`, strips `console`/`debugger`, splits vendor chunks `vendor-supabase`, `vendor-gsap`, `vendor-icons`, `vendor-router`, `vendor-react`, and runs custom `orbitSeo` plugin to generate `robots.txt` and `sitemap.xml`)
- **Preview**: `npm run preview` (serves with `vercel.json` headers + dynamic CSP)
- **Unit tests**: `npm test` (`node --test` across 11 unit test files)
- **Lint**: No `lint` script is defined in `frontend/package.json`.

---

## 2. Folder Structure

- `frontend/public/`: Static assets (`brand/`, `images/collaborations/`, `images/team/`, favicons, `site.webmanifest`).
- `frontend/src/App.jsx` & `main.jsx`: Root router, lazy-loaded routes, `<ErrorBoundary>`, `<ThemeProvider>`, `<PageTransitionProvider>`.
- `frontend/src/components/`: Public/shared UI (`PublicLayout`, `SiteHeader`, `SiteFooter`, `ErrorBoundary`, `CurtainOverlay`, `EventCard`, `EventBanner`, `EventImage`, `EventCategories`, `WeekendEvents`, `UpcomingEvents`, `Collaborations`, `CommunityAvatar`, `AboutSection`, `WhoItsForPanels`, `OrbitDiscovery`, `OrbitRings`, `OrbitCursor`, `StarField`, `StackedCards`, `ChooseOrbitCta`, `BackNavButton`, `Logo`, `TimeField`).
- `frontend/src/components/admin/`: Admin modals/fields (`CommunityFormFields`, `CommunitySelect`, `EventSponsorsField`, `OrganiserAccessSection`, `QuickAddCommunityModal`, `SponsorFormModal`, `SponsorImportModal`, `SponsorSponsorshipsModal`, `VenueDetailsModal`, `VenueFormModal`, `VenueMatchModal`, `VenueSelect`).
- `frontend/src/config/`: `csp.js`, `timezone.js`, `venueOptions.js`.
- `frontend/src/data/`: Static data (`collaborations.js`, `communityLinks.js`, `navigation.js`, `team.js`).
- `frontend/src/hooks/`: `ThemeContext.jsx`, `PageTransitionContext.jsx`, `useAutoDismiss.js`, `useMobileStickyStack.js`, `useOffscreenPause.js`, `useScrollDirection.js`, `useWeekendEvents.js`.
- `frontend/src/pages/`: Public pages, `admin/` pages, `organiser/` pages, `ResetPassword.jsx`.
- `frontend/src/seo/`: `useSeo.js`.
- `frontend/src/services/`: `api.js`, `adminApi.js`, `organiserApi.js`, `supabase.js`.
- `frontend/src/styles/`: `index.css`, `site.css`, `admin.css`, `organiser.css`, `page-transition.css`.
- `frontend/src/utils/`: Utility modules (`communityLogo`, `eventCategory`, `eventStatus`, `eventType`, `gsap`, `imageUrl`, `organiserFormat`, `pagination`, `registrationStatus`, `routePreload`, `singleSubmission`, `textMotion`, `times`, `venueDisplay`, `weekends`, `weeklyUpdate`).

---

## 3. Routes, Pages & API Calls

All routes are lazy-loaded with `React.lazy` and wrapped in `<Suspense>` + `<ErrorBoundary>`.

### Public Pages (`<PublicLayout />`)
- `/` → `HomePage.jsx`: No direct API calls (child components `EventCategories`, `UpcomingEvents`, `Collaborations`, and `useWeekendEvents` fetch data).
- `/events` → `EventsPage.jsx`: `api.getWeekendEvents(start, end)` → `events.json` snapshot (fallback `GET /api/events/weekends?start=...&end=...`).
- `/events/:slug` → `EventDetailPage.jsx`: `api.getEventFromSnapshot(slug)` and `api.getEvent(slug)` → `GET /api/events/:slug`.
- `/communities` → `CommunitiesPage.jsx`: `api.getCommunities()` → `communities.json` snapshot (fallback `GET /api/communities`).
- `/community` → `CommunityPage.jsx`: No API calls.
- `/attending` → `AttendingPage.jsx`: No API calls.
- `/hosting` → `HostingPage.jsx`: No API calls.
- `/collaborate` → `CollaborationsPage.jsx`: `fetch('https://api.web3forms.com/submit', { method: 'POST' })`.
- `/coming-soon` → `ComingSoonPage.jsx`: No API calls.
- `*` → `NotFoundPage.jsx`: No API calls.
- `/reset-password` → `ResetPassword.jsx`: `getSupabaseClient()` (`supabase.auth.*`).

### Admin Pages (`/admin/login` public; `/admin/*` guarded by `<AdminLayout />`)
- `/admin/login` → `AdminLoginPage.jsx`: `supabase.auth.getSession()`, `fetch('/api/auth/login', { method: 'POST' })`.
- `AdminLayout.jsx`: `supabase.auth.getSession()`, `supabase.auth.onAuthStateChange()`, `fetch('/api/auth/logout', { method: 'POST' })`.
- `/admin` → `AdminDashboardPage.jsx`: includes the `"Needs attention"` card (loading/error/all-clear states; hides zero counts; each row links to the matching filtered Events or Venues list). Calls `adminApi.getDashboard()`, `getEvents()`, `getUsage()`, `importEvent()`, `createEvent()`, `restoreEvent(id)`, `getEvent(id)`, `updateEvent(id, event)`, `publishEvent(id)`.
- `/admin/events` → `AdminEventsPage.jsx`: desktop layout uses heading + total count, 5 tabs with API counts (`All`, `Published`, `Drafts`, `Needs review`, `Deleted`), search + `AdminDropdown` controls (`When`, `Sort`) + date picker + conditional `Clear filters`, 5-column table (`Event`, `Date`, `Organiser`, `Status`, `Actions` with `⋯` menu), 10/page pagination (`Previous` / `Page X of Y` / `Next`), and URL-synced query state (`tab`, `when`, `date`, `sort`, `search`, `page`). Mobile keeps its filter sheet with the new `When` and combined `Sort` options. Calls `adminApi.getEvents()`, `getDeletedEvents()`, `deleteEvent(id)`, `permanentlyDeleteEvent(id)`, `restoreEvent(id)`.
- `/admin/events/:id/edit` → `AdminEventEditorPage.jsx`: `adminApi.getEvent(id)`, `getEventChanges(id)`, `getCommunities()`, `getVenues()`, `updateEvent(id, event)`, `publishEvent(id)`, `unpublishEvent(id)`, `refreshEvent(id)`, `refetchEventBanner(id, url)`, `uploadEventBanner(id, file)`, `updateEventAttendance(id, payload)`.
- `/admin/communities` → `AdminCommunitiesPage.jsx`: desktop layout matches Admin Events (`.ev-*` + `AdminDropdown`): heading + total count, 4 tabs with API counts (`All`, `Incomplete`, `Complete`, `Type not set`), search + `Type` filter (`All`, `Students`, `Professionals`, `Not set`) + `Sort` (`Name A–Z`, `Name Z–A`, `Recently added`, `Recently updated`), 5-column table (`Community`, `Website`, `Type` with inline `AdminDropdown`, `Status` showing `Complete` or missing items like `No logo, No link`, `Actions` `⋯` menu with Edit/Delete), and 10/page pagination (`Previous` / `Page X of Y` / `Next`). Mobile layout unchanged. Calls `adminApi.getCommunities()`, `updateCommunity(id, community)`, `deleteCommunity(id)`.
- `/admin/organisers` → `AdminOrganisersPage.jsx`: renders `OrganiserAccessSection.jsx` (`adminApi.getCommunities()`, `getOrganisers()`, `createOrganiser()`, `resetOrganiserPassword()`, `setOrganiserStatus()`).
- `/admin/venues` → `AdminVenuesPage.jsx`: desktop layout matches Admin Events (`.ev-*` + `AdminDropdown`): heading + total count, 3 tabs with counts (`All`, `Needs matching`, `Needs details`), search + `Capacity`/`Type`/`Cost` dropdowns + conditional `Clear filters` + `Sort` (`Name A–Z`, `Name Z–A`, `Most events`, `Capacity high–low`, `Recently added`), 6-column flat table (`Venue`, `Type`, `Capacity`, `Cost`, `Events`, `Actions` with `⋯` menu for `View`, `Edit`, `Quick fill`, `Merge`, `Delete`; missing values show `—` with an amber dot beside the name), single-row pagination, and flat `Needs matching` table preserving Venue Assistant suggestions (`Link to <venue>`, `Create new venue`, `Check manually`, grouped variants, `⋯` menu for `Mark TBA` and `Choose another venue`). Mobile layout unchanged. Calls `adminApi.getVenues()`, `getUnmatchedVenues()`, `getVenueEvents(id)`, `updateVenue(id, payload)`, `deleteVenue(id)`, `linkVenue(id, payload)`, `markVenuesTba(eventIds)`, `mergeVenues(payload)`.
- `/admin/sponsors` → `AdminSponsorsPage.jsx`: desktop layout matches Admin Events/Venues/Communities (`.ev-*` + `AdminDropdown`, capped at `max-width: 880px` left-aligned on `>=1024px`): heading + total count, `[Import from events]` + `[+ Add sponsor]`, 3 tabs with counts (`All`, `With events`, `No logo`), single-row search + `Industry`/`Community` filters + `Sort`, bordered filled `.ev-table` (`Sponsor` with 36px white rounded logo square falling back to first letter on missing/error, `Events sponsored`, `Actions` with visible pencil `Edit` button and `⋯` menu for `View details`, `Sponsorships`, `Delete`), 10/page pagination, and read-only `SponsorDetailsModal.jsx` (uses `getSponsor(id)`). Mobile layout unchanged. Calls `adminApi.getSponsors()`, `getSponsor(id)`, `getVenues()`, `getEvents()`, `deleteSponsor(id)`.
- `/admin/collaborations` → `AdminCollaborationsPage.jsx`: desktop layout matches Admin Events (`.ev-*`): heading + total count, tabs (`All`, `Published`, `Hidden` with counts), search box, 5-column flat table (`Order` with 1-based display index and up/down arrows disabled when filtered or saving, `Collaboration` with 48px thumbnail + event name + community, `Date`, clickable `Status` pill toggling published/hidden, `Actions` `⋯` menu with `Edit`, `Open post`, `Delete`). Mobile layout unchanged. Calls `adminApi.getCollaborations()`, `getCommunities()`, `importDefaultCollaborations()`, `uploadCollaborationImage()`, `createCollaboration()`, `updateCollaboration(id, payload)`, `deleteCollaboration(id)`.
- `/admin/weekly-update` → `AdminWeeklyUpdatePage.jsx`: `adminApi.getEvents()`.
- `/admin/import` → `AdminImportPage.jsx`: `adminApi.getCommunities()`, `getVenues()`, `importEvent()`, `createEvent()`, `updateEvent()`, `publishEvent()`.
- `/admin/settings` → `AdminSettingsPage.jsx`: `adminApi.getIntegrationSettings()`, `rebuildSnapshot()`, `exportEvents()`, `emailEventReport()`.

### Organiser Pages (`/organiser/login` public; `/organiser/*` guarded by `<OrganiserLayout />`)
- `OrganiserLayout.jsx`: `organiserApi.me()`, `organiserApi.logout()`.
- `/organiser/login` → `OrganiserLoginPage.jsx`: `organiserApi.me()`, `organiserApi.login({ username, password })`.
- `/organiser` & `/organiser/dashboard` → `OrganiserDashboardPage.jsx`: `organiserApi.getDashboard()`.
- `/organiser/events` → `OrganiserEventsPage.jsx`: `organiserApi.getEvents()`.
- `/organiser/venues` → `OrganiserVenuesPage.jsx`: `organiserApi.getVenues()`.
- `/organiser/sponsors` → `OrganiserSponsorsPage.jsx`: `organiserApi.getSponsors()`.

---

## 4. API Calls in Components, Hooks & Modals

- **`components/Collaborations.jsx`**: `api.getCollaborations(signal)` → `GET /api/collaborations` (with `collaborations.json` snapshot fallback).
- **`components/EventCategories.jsx`**: `api.getWeekendEvents(start, end, signal)` → `GET /api/events/weekends` (with `events.json` snapshot fallback).
- **`components/UpcomingEvents.jsx`**: `api.getWeekendEvents(start, end, signal)` → `GET /api/events/weekends` (with `events.json` snapshot fallback).
- **`hooks/useWeekendEvents.js`**: `api.getWeekendEvents(start, end, signal)` → `GET /api/events/weekends` (with `events.json` snapshot fallback).
- **`components/PublicLayout.jsx`**: Subscribes to `onServerWakeChange` (`src/services/api.js`) for Render cold-start UI.
- **`components/admin/CommunityFormFields.jsx`**: `adminApi.uploadCommunityLogo({ dataUrl, nameHint })` → `POST /api/admin/communities/logo`.
- **`components/admin/EventSponsorsField.jsx`**: `adminApi.getSponsors({}, signal)` → `GET /api/admin/sponsors`; `adminApi.addSponsorship(sponsor.id, { event_id })` → `POST /api/admin/sponsors/:id/sponsorships`.
- **`components/admin/OrganiserAccessSection.jsx`**: `adminApi.getCommunities()`, `adminApi.getOrganisers()`, `adminApi.createOrganiser()`, `adminApi.resetOrganiserPassword()`, `adminApi.setOrganiserStatus()`.
- **`components/admin/QuickAddCommunityModal.jsx`**: `adminApi.createCommunity(...)` → `POST /api/admin/communities`.
- **`components/admin/SponsorFormModal.jsx`**: `adminApi.uploadSponsorLogo()`, `adminApi.updateSponsor()`, `adminApi.createSponsor()`.
- **`components/admin/SponsorImportModal.jsx`**: `adminApi.getSponsorImportPreview()`, `adminApi.importSponsorsFromEvents()`.
- **`components/admin/SponsorSponsorshipsModal.jsx`**: `adminApi.getSponsor(id)`, `adminApi.addSponsorship(id, payload)`, `adminApi.deleteSponsorship(id)`.
- **`components/admin/VenueFormModal.jsx`**: `adminApi.updateVenue(id, payload)`, `adminApi.createVenue(payload)`.

---

## 5. State Management, Auth Flow, Troubleshooting & Env Vars

- **State Management**: React Context (`ThemeProvider`, `PageTransitionProvider`) + local component state.
- **Cold-Start & Troubleshooting**:
  - *Render cold start*: `api.js` retries `502`/`503`/`504`/network errors up to ~60s; `PublicLayout` shows `"Waking up the server…"` after 3s and a `"Try again"` button if unreachable.
  - *Expired admin session*: Redirects to `/admin/login?next=...`, preserves unsaved event editor drafts in `sessionStorage`, and restores after sign-in.
  - *Web3Forms blocked*: Ensure `VITE_WEB3FORMS_ACCESS_KEY` is set and `https://api.web3forms.com` is in `frontend/vercel.json` `connect-src`.
- **Organiser Auth**: Cookie-based (`credentials: 'include'`). `OrganiserLayout` calls `organiserApi.me()`; 401s redirect to `/organiser/login`.
- **Environment Variables (`frontend/.env.example`)**: `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_ORBIT_INSTAGRAM_URL`, `VITE_SITE_URL`, `VITE_WEB3FORMS_ACCESS_KEY`, `VITE_PUBLIC_DATA_URL`, `VITE_API_PROXY_TARGET`.

---

## 6. Design System & Component Hierarchy

- **Direction**: **Orbit Afterdark** — warm-dark editorial experience; coordinated light theme supported via saved theme toggle (`orbit-theme` in `localStorage`, defaults to dark).
- **Color Tokens (`src/styles/index.css`)**: `--color-canvas` (`#111110`), `--color-surface` (`#191918`), `--color-surface-raised` (`#222220`), `--color-text` (`#F2F0EA`), `--color-text-secondary` (`#A09E96`), `--color-border` (`#30302D`), `--color-accent` (`#C7A77B`), `--color-accent-soft` (`#29231C`).
- **Typography**: `Manrope` (Display `clamp(2.75rem, 6vw, 5.5rem)`, Page title `clamp(2rem, 4vw, 3.5rem)`), `Inter` (Body `1rem` / `1.55–1.7`), `DM Mono` (Metadata/eyebrows `0.6875rem–0.75rem`).
- **Layout & Grid**: 4 px spacing base, ~1,200–1,280 px max-width, 12-column grid, 2 cards/row on mobile and 4 cards/row on desktop (`>= 1140px`), 16:9 image aspect ratio, `>= 44x44px` touch targets, `Asia/Kolkata` dates/times.
- **Cross-references**: See [BACKEND.md](BACKEND.md) and [DATABASE.md](DATABASE.md).

---

## 7. Known Issues / TODOs / Incomplete Features

- No `lint` script is configured in `frontend/package.json`.
- `vercel.json` hardcodes the Render backend URL (`https://orbitdev-qzdo.onrender.com/api/organiser/:path*`) for `/api/organiser` rewrites.
