<div align="center">

# 🎟️ Seat Alerter

**Zero-login, real-time movie ticket opening & seat availability tracker for Hyderabad cinemas.**

Built with **Next.js 15 (App Router)**, **TypeScript**, **Supabase (PostgreSQL + Prisma)**, **Upstash Redis & QStash**, **Resend**, and **React Email**.

[![Next.js](https://img.shields.io/badge/Next.js-15-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?style=flat-square&logo=prisma)](https://www.prisma.io/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)
[![Upstash](https://img.shields.io/badge/Upstash-Redis%20%26%20QStash-00E9A3?style=flat-square&logo=upstash&logoColor=white)](https://upstash.com/)
[![Resend](https://img.shields.io/badge/Resend-React%20Email-000000?style=flat-square)](https://resend.com/)

[Architecture](#system-architecture) • [Engineering Highlights](#engineering-highlights) • [API Reference](#api-reference) • [Local Setup](#local-setup) • [Deployment](#deployment-vercel--upstash-qstash)

</div>

---

## Overview

High-demand Telugu and Pan-India theatrical drops in Hyderabad (Prasads PCX, AMB Cinemas, PVR Nexus, RTC X Roads 70MM FDFS) sell out within minutes of listings going live on **District (`district.in` by Zomato)**.

**Seat Alerter** eliminates manual refreshing with a **zero-login, 4-field alert pipeline**:
1. Pick any live or upcoming release (or track a custom title before it is even listed).
2. Select **"Any Theatre"** or multi-select across **42 curated Hyderabad multiplexes & iconic single screens** grouped by locality.
3. Choose a target date and enter an email address.
4. Receive **Email #1** immediately upon registration (with a one-click tokenized manage/close link), and **Email #2** the moment District opens showtimes—automatically closing the alert so you never receive spam.

---

## Engineering Highlights

- **Batched O(Movie × Date) Showtime Polling:**
  The background worker (`POST /api/cron/check-alerts`) groups all active `MONITORING` alerts by unique `(movieSlug, targetDate)` pairs. Whether 1 user or 1,000 users are watching the same release, District is polled **only once** per pair.
- **SHA-256 Change Detection & Distributed Idempotency:**
  Normalized showtime payloads are hashed (`SHA-256`) and cached in **Upstash Redis** (`district_hash:{movieSlug}:{targetDate}`). Before dispatching Email #2, the worker acquires a 72-hour `SETNX` lock (`alert_sent:{alertId}`) to guarantee at-most-once delivery across concurrent cron runs.
- **Resend Free-Tier Quota Guard & Batching:**
  Tracks daily outbound volume in Redis (`resend_daily_count:YYYY-MM-DD`) and dispatches notifications using `resend.batch.send()` (up to 100 emails/request) while respecting daily free-tier limits.
- **Serverless-Safe Scraping (Zero Headless Browsers):**
  Uses lightweight `fetch` + `cheerio` with `AbortSignal.timeout(8000)` instead of Playwright/Puppeteer, keeping Vercel serverless bundles fast and well under the 250 MB limit. Includes optional **TMDB India Theatrical** catalog backup and **Apify** proxy adapter (`APIFY_TOKEN`) when datacenter IPs are rate-limited.
- **4-Tier Freshness & Regional Ranking Engine:**
  `GET /api/movies` serves a Redis-cached (`hyd_movies_ranked`, TTL `300s`), deterministically ranked catalog:
  1. **Newly Discovered** (`firstSeenAt < 48h`) — pinned top with `NEW` badge & relative timestamp
  2. **Bookings Open** (`BOOKINGS_OPEN`) — sorted by latest status transition
  3. **Upcoming Releases** (`COMING_SOON`) — nearest release date + live alert demand (`activeAlertCount`)
  4. **Auto-Purge:** Releases older than 35 days without active bookings are automatically pruned from `CachedMovie`.
- **Zero-Login Tokenized Management:**
  No passwords or OAuth friction. The management link in each confirmation email opens its alert in the drawer and authorizes cancellation.

---

## System Architecture

```mermaid
flowchart LR
    U[User Browser] -->|POST /api/alerts| API[Next.js 15 App Router]
    API -->|Save MONITORING Alert| DB[(Supabase PostgreSQL)]
    API -->|Send Email #1 Confirmation| R[Resend + React Email]

    Q[Upstash QStash Cron\nEvery 5 mins] -->|Signed POST /api/cron/check-alerts| CRON[Cron Worker]
    CRON -->|Sync Catalog 15m throttle| D[district.in / TMDB Backup]
    CRON -->|Group by movieSlug + date| D
    CRON -->|SHA-256 Hash & SETNX Lock| REDIS[(Upstash Redis)]
    CRON -->|resend.batch.send Email #2| R
    CRON -->|Mark TRIGGERED_CLOSED| DB
```

---

## Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Framework** | Next.js 15 (App Router), React 19, TypeScript | Full-stack SSR UI & API Route Handlers |
| **Styling** | Tailwind CSS v4, `lucide-react`, `Inter` + `JetBrains Mono` | Minimal obsidian dark-mode UI (`#09090b` / `#121215`) |
| **Database & ORM** | Supabase PostgreSQL + Prisma 6 | Persistent `Alert`, `CachedMovie`, and `Theatre` tables (`DATABASE_URL` pooler + `DIRECT_URL` migrations) |
| **Cache & Locks** | Upstash Redis (`@upstash/redis`) | Ranked movie cache, `SHA-256` showtime hashes, `SETNX` idempotency locks, daily rate counters |
| **Scheduler** | Upstash QStash (`@upstash/qstash`) | Signed 5-minute cron triggers with `CRON_SECRET` / QStash signature verification |
| **Email Pipeline** | Gmail SMTP (`nodemailer`) + Resend + `@react-email/components` | Sends dark-themed transactional emails (Confirmation #1 & Tickets Opened #2) to any email |
| **Validation & Parsing** | Zod + Cheerio | Strict API schema validation & lightweight HTML/SSR JSON extraction |

---

## API Reference

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `GET` | `/api/movies` | Returns ranked Hyderabad releases from Redis / Postgres (auto-syncs if empty) | Public |
| `POST` | `/api/movies/sync` | Flushes `hyd_movies_ranked` cache and triggers live District + TMDB sync | Public / Admin |
| `GET` | `/api/alerts?email=...` | Looks up the alert associated with the management link | Email param and bearer management token |
| `POST` | `/api/alerts` | Validates input, prevents duplicates, persists alert, and sends Email #1 | Public |
| `DELETE` | `/api/alerts/[id]` | Closes an alert (`CANCELLED`) after verifying its management token | `manageToken` |
| `POST` | `/api/alerts/[id]/simulate` | Dev-only endpoint (`403` in production) to test Email #2 & auto-close flow | Dev only |
| `POST` | `/api/cron/check-alerts` | Syncs catalog (15m throttle), polls District showtimes, batches Email #2, closes matched alerts | `CRON_SECRET` or QStash signature |

---

## Database Schema

Defined in [`prisma/schema.prisma`](prisma/schema.prisma):

- **`Alert`**: Stores `email`, `movieId`, `movieTitle`, `theatreIds[]`, `theatreNames[]`, `theatreKey`, `targetDate`, `status` (`MONITORING | TRIGGERED_CLOSED | CANCELLED`), `manageToken`, `createdAt`, `triggeredAt`, with a compound unique constraint on `[email, movieId, theatreKey, targetDate, status]`.
- **`CachedMovie`**: Stores `districtSlug` (unique), `districtUrl`, `title`, `language`, `posterUrl`, `releaseDate`, `bookingStatus` (`COMING_SOON | BOOKINGS_OPEN | LIMITED_SHOWS`), `firstSeenAt`, `lastUpdatedAt`, `isNewArrival`, and `activeAlertCount`.
- **`Theatre`**: Seeded with 42 verified District Hyderabad venues (`slug`, `name`, `area`, `locality`, `localityLabel`, `venueType`, `formatTags[]`, `keywords[]`).

---

## Project Structure

```text
├── prisma/
│   ├── schema.prisma               # PostgreSQL models (Alert, Theatre, CachedMovie)
│   └── seed.ts                     # Seeds 42 verified District Hyderabad theatres
├── frontend/
│   ├── src/
│   │   ├── app/                # Next.js pages, styles, and API route entry points
│   │   └── components/         # Interactive UI
│   ├── public/                 # Static assets
│   ├── next.config.ts
│   ├── postcss.config.mjs
│   └── tsconfig.json
├── backend/
│   └── src/
│       ├── api/                # API handlers and cron workers
│       ├── lib/                # Database, mail, Redis, and providers
│       └── emails/             # Transactional email templates
├── shared/
│   └── src/
│       ├── data/               # Shared reference data
│       ├── lib/                # Browser-safe common helpers and tests
│       └── types/              # Application contracts
├── scripts/                    # Database migration and seed utilities
├── package.json
└── tsconfig.json
```

---

## Local Setup

### 1. Clone & Install
```bash
git clone https://github.com/nipunnamburi/seat-alerter.git
cd seat-alerter
npm install
```

### 2. Configure Environment
```bash
cp .env.example .env
```
Fill in `.env` with your **Supabase** (`DATABASE_URL`, `DIRECT_URL`), **Upstash Redis** (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`), **Resend** (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`), `CRON_SECRET`, and optional `TMDB_API_KEY` / `APIFY_TOKEN`.

### 3. Push Schema & Seed Theatres
```bash
npx prisma db push
npm run db:seed
```

### 4. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000), create an alert, and test the **Simulate Tickets Opening (#2)** flow.

---

## Deployment (Vercel + Upstash QStash)

1. Import the repository on [Vercel](https://vercel.com/new) (`postinstall` runs `prisma generate` automatically).
2. Add all environment variables from `.env` in **Vercel → Project Settings → Environment Variables**, setting `NEXT_APP_URL` to your deployed `https://your-app.vercel.app` URL.
3. Add `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY` from **Upstash Console → QStash**.
4. Create a QStash schedule targeting `POST https://your-app.vercel.app/api/cron/check-alerts` with cron `*/5 * * * *`.


Frontend components import browser-safe helpers and contracts from `shared/src`.
API route files in `frontend/src/app/api` export handlers from `backend/src/api` and
declare Next.js route configuration locally. Keep database clients, credentials,
mail delivery, and provider fetching in `backend/src`.

Run the application from the repository root with `npm run dev`.
Use `npm run typecheck` to check the project and
`node --import tsx --test shared/src/lib/*.test.ts` to run the movie tests.
Database commands continue to use the root `prisma/` directory.

The root package manages dependencies and commands for the application. Next.js runs from
`frontend/` and loads the repository-root `.env`. Backend handlers execute through the
Next.js API entry points. Vercel uses the repository root and outputs `frontend/.next`.


## Seat Watch feature

Seat Watch is integrated at `/seat-watch`, with a link in the main navigation.
It supports District and BookMyShow movie/date/theatre/showtime discovery, auditorium specifications,
seat selection and seat alert management. BookMyShow listings and seat maps use independently
published seats.movie snapshots.

Feature files live in:

- `frontend/src/app/seat-watch/` and `frontend/src/components/seat-watch/`
- `backend/src/api/seat-watch/` and `backend/src/lib/seat-watch/`
- `shared/src/seat-watch/` for types, parsing and auditorium specifications
- `backend/src/scripts/seat-watch/` for the local worker and Render startup
- `backend/src/tests/seat-watch/` for the existing 20 regression tests

Seat Watch models share the parent's Prisma client and database.
The additive migration `20261224120000_add_seat_watch` creates its three tables.
Apply migrations to the intended database before using saved seat alerts.
No existing database data was copied from the standalone app.

`npm run dev` serves the complete Seat Alerter app including Seat Watch.
`npm run test:seat-watch` checks the new feature.
`npm run worker:watch-seats` runs the per-watch worker using root environment variables.
`npm run start:monitor` starts the production app with optional Seat Watch polling.
Set `SEAT_WATCH_MONITOR_ENABLED=true` and `CRON_SECRET` for polling.

For Render, build from the repository root using `backend/Dockerfile.seat-watch`.
Configure the same database as the frontend, email credentials, `CRON_SECRET`,
`SEAT_WATCH_INGEST_TOKEN` and the public `FRONTEND_URL`.
The Docker image contains Chromium. Keep it on an always-running service.
For Vercel, the existing deployment can serve the feature UI and APIs;
District Chromium capture and continuous polling require the Render service.
Set `SEAT_WATCH_BACKEND_URL` on Vercel to the Render service URL to forward Seat Watch API calls. Leave it empty on Render and locally.
