# The Orbit

**The Orbit** is a weekend-first Hyderabad tech & community event discovery platform. All event dates and times are grounded in `Asia/Kolkata` (IST).

## Quick Start

1. **Database**: Apply migrations `001`–`016` in `database/migrations/` to your Supabase PostgreSQL project and run the owner bootstrap SQL (see [DATABASE.md](DATABASE.md)).
2. **Backend**:
   ```bash
   cd backend
   cp .env.example .env   # fill in Supabase, auth, and optional AI/SMTP keys
   npm install
   npm run dev            # http://localhost:4000
   ```
3. **Frontend**:
   ```bash
   cd frontend
   cp .env.example .env   # fill in VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, etc.
   npm install
   npm run dev            # http://localhost:5173 (proxies /api to localhost:4000)
   ```

## Documentation

- [BACKEND.md](BACKEND.md) — Express API architecture, endpoints, Zod schemas, auth, jobs, and environment variables.
- [FRONTEND.md](FRONTEND.md) — React + Vite + Tailwind v4 app, routes, API calls, auth flows, and design system.
- [DATABASE.md](DATABASE.md) — Supabase PostgreSQL schema, RLS policies, views, RPCs, migrations, and read/write map.
