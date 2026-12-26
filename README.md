<div align="center">

# 🎟️ Seat Alerter

**Zero-login movie ticket opening alerts, seat availability tracking, and an OTT release watchlist.**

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

### Explore the app

| Route | Purpose |
|---|---|
| `/` | District ticket-opening alerts, with Hyderabad and Bengaluru city selection |
| `/bookmyshow-theatres` | BookMyShow theatre and ticket-opening tracking |
| `/seat-watch` | Discover a show, inspect its seat map, and create a seat availability alert |
| `/watchlist` | Load saved seat alerts by email, run checks, pause/resume, or delete watches |
| `/watchlist/ott` | Browse OTT releases and save movies in the current browser |

The shared navigation links District, BookMyShow, Seat Watch, and Watchlist / OTT.
The interface uses a cinema-inspired dark palette, warm gold accents, and editorial headings.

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
| **Styling** | Tailwind CSS v4, `lucide-react`, `Inter` + `JetBrains Mono` | Cinema-inspired dark UI with warm gold accents and editorial headings |
| **Database & ORM** | Supabase PostgreSQL + Prisma 6 | Persistent `Alert`, `CachedMovie`, and `Theatre` tables (`DATABASE_URL` pooler + `DIRECT_URL` migrations) |
| **Cache & Locks** | Upstash Redis (`@upstash/redis`) | Ranked movie cache, `SHA-256` showtime hashes, `SETNX` idempotency locks, daily rate counters |
| **Scheduler** | Upstash QStash (`@upstash/qstash`) | Signed 5-minute cron triggers with `CRON_SECRET` / QStash signature verification |
| **Email Pipeline** | Gmail SMTP (`nodemailer`) + Resend + `@react-email/components` | Sends dark-themed transactional emails (Confirmation #1 & Tickets Opened #2) to any email |
| **Validation & Parsing** | Zod + Cheerio + LinkeDOM | API schema validation, District extraction, and Cinebuds OTT release parsing |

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

### OTT and settings APIs

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `GET` | `/api/ott` | Cinebuds releases with source attribution and fetch timestamp; cached for up to one hour | Public |
| `GET` | `/api/site-settings` | Current feature and maintenance settings | Public |
| `POST` | `/api/admin` | Sign in with `{ "username": "...", "password": "..." }` | Configured admin credentials; same-origin request |
| `GET` | `/api/admin` | Read site settings | Admin session cookie |
| `PATCH` | `/api/admin` | Replace the complete site settings object | Admin session cookie; same-origin request |
| `DELETE` | `/api/admin` | Sign out and clear the session | Same-origin request |

These endpoints run through the Next.js app; `SEAT_WATCH_BACKEND_URL` only forwards Seat Watch APIs.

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
│       ├── types/              # Application contracts
│       ├── seat-watch/         # Seat Watch contracts, parsing, and auditorium data
│       ├── ott/                # OTT release and feed contracts
│       └── admin/              # Site settings validation and defaults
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
Fill in `.env` with your **Supabase** (`DATABASE_URL`, `DIRECT_URL`), **Upstash Redis** (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`), email delivery credentials (Gmail SMTP or Resend), `CRON_SECRET`, and optional `TMDB_API_KEY` / `APIFY_TOKEN`. For the admin settings API, also add `ADMIN_USERNAME` and `ADMIN_PASSWORD` as described below.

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
seat selection and alert creation. Saved seat alert management lives separately at `/watchlist`.
BookMyShow listings and seat maps use independently
published seats.movie snapshots.

Feature files live in:

- `frontend/src/app/seat-watch/` and `frontend/src/components/seat-watch/`
- `backend/src/api/seat-watch/` and `backend/src/lib/seat-watch/`
- `shared/src/seat-watch/` for types, parsing and auditorium specifications
- `backend/src/scripts/seat-watch/` for the local worker and Render startup
- `backend/src/tests/seat-watch/` for the regression tests

Seat Watch models share the parent's Prisma client and database.
The additive migration `20261224120000_add_seat_watch` creates its three tables.
Apply migrations to the intended database before using saved seat alerts.
No existing database data was copied from the standalone app.

`npm run dev` serves the complete Seat Alerter app including Seat Watch.
`npm run test:seat-watch` checks the new feature.
`npm run worker:watch-seats` runs the per-watch worker using root environment variables.
`npm run build:seat-watch` builds the dedicated API-only Render service.
`npm run start:monitor` starts that service with optional Seat Watch polling.
The normal `npm run build` / `npm start` commands continue to serve the Vercel app.
Set `SEAT_WATCH_MONITOR_ENABLED=true` and `CRON_SECRET` for polling.

For Render, build from the repository root using `backend/Dockerfile.seat-watch`.
Configure the same database and Upstash Redis as Vercel, email credentials, `CRON_SECRET`,
`SEAT_WATCH_INGEST_TOKEN` and the public `FRONTEND_URL`.
The Docker image contains Chromium. Keep it on an always-running service.
For Vercel, the existing deployment can serve the feature UI and APIs;
District Chromium capture and continuous polling require the Render service.
Set `SEAT_WATCH_BACKEND_URL` on Vercel to the Render service URL to forward Seat Watch API calls. Leave it empty on Render and locally.


## Watchlist and OTT tracker

`/watchlist` loads seat alerts using the email entered in the page, the `email` query
parameter, or the last email remembered in the browser. It provides live checks,
simulation, pause/resume, deletion, and capture/worker setup help. Seat notification
emails now link to `/watchlist?email=...`. Create new seat alerts at `/seat-watch`;
continuous monitoring still requires the worker described above.

`/watchlist/ott` provides title search, language and platform filters, and four views:
**Coming soon**, **Streaming now**, **Date to be announced**, and **Saved movies**.
The backend parses release cards from Cinebuds and returns reported, expected, or
unannounced dates. Status grouping uses the current date in India. Streaming status
reflects the published date; the app does not verify playback availability with each
streaming service. Source links and expected-date labels appear on each card.

The feed uses Next.js server caching with a one-hour revalidation interval. The UI's
Refresh button requests the feed again and can return the existing cached result.
No OTT-specific API key or database migration is required. Saved movies use browser
`localStorage` under `seat-alerter:ott-watchlist`; they do not sync between browsers
or devices and do not create email alerts.

Feature files live in:

- `frontend/src/app/watchlist/` and `frontend/src/components/ott/`
- `frontend/src/components/seat-watch/SeatWatchList.tsx`
- `backend/src/api/ott/` and `backend/src/lib/ott/`
- `shared/src/ott/` and `backend/src/tests/ott/`

Run the OTT parser regression tests from the repository root:

```bash
npx vitest run --config backend/src/tests/ott/vitest.config.ts
```

## Admin settings API

Add these variables to the repository-root `.env` for local use, and to the hosting
environment serving `/api/admin` in production:

```dotenv
ADMIN_USERNAME="your-admin-username"
ADMIN_PASSWORD="replace-with-a-unique-password-at-least-20-characters-long"
```

Admin sign-in requires configured Upstash Redis and a password of at least 20
characters. Sessions last eight hours and use an HTTP-only cookie, with the secure
flag enabled in production. Settings persist in Redis at `site:settings:v1`.
There is currently no admin page; use the API from a same-origin client.

`PATCH /api/admin` accepts the complete settings object below. All boolean fields
are required; `maintenanceMessage` must contain 1–240 characters after trimming.
These are also the defaults when no settings have been saved:

```json
{
  "district": true,
  "bengaluru": false,
  "bookmyshow": false,
  "seatWatch": false,
  "ott": false,
  "maintenance": false,
  "maintenanceMessage": "We’re making a few improvements. Please check back soon."
}
```

The settings API stores and exposes these values. Feature visibility and maintenance
mode are not yet wired into the application UI, so saving a flag currently does not
hide routes or stop their APIs. No Prisma migration is needed for these settings.


### Admin controls

Open `/admin` to manage public features and maintenance mode. Configure
`ADMIN_USERNAME`, a unique `ADMIN_PASSWORD` of at least 20 characters, and the
existing Upstash Redis variables on each deployment. Generate a password with
`openssl rand -base64 32` and store it in the deployment environment.

The three public features are District Hyd, Seat Watch, and OTT Tracker, enabled
by default. Bengaluru and standalone BookMyShow pages remain unavailable. Save changes in the dashboard to
persist them in Redis. Use the same Redis database across frontend and backend
deployments so controls agree. Settings updates affect new requests. Existing
in-flight work can finish. Maintenance returns HTTP 503 on public pages and APIs,
while `/admin` remains available for recovery. No database migration is required.

Admin sessions expire after eight hours. Login is limited to 30 attempts per
15-minute window across the deployment. Signing out revokes the session.


## Render health endpoint

`GET /health` returns HTTP 200 with `{"status":"ok"}` and
`Cache-Control: no-store`. It is unauthenticated and dynamically served. Middleware
allows this exact path before reading site settings, so maintenance mode, disabled
features, or unavailable Redis do not block it. This is a process liveness check;
it does not check database connectivity, provider availability, or worker progress.

The Render image (`backend/Dockerfile.seat-watch`) runs `npm run start:monitor`,
which starts the API-only Next.js service from `backend/seat-watch-app/`,
bound to `0.0.0.0` on Render's
`PORT` (locally defaulting to 4000). Therefore the route is directly available at
`https://YOUR-SERVICE.onrender.com/health`; no extra server or port is required.
Only `/api/seat-watch` routes are forwarded by the Vercel rewrite configuration.
Calling `/health` on Vercel checks Vercel, not the Render process.

After deploying the change, verify the direct service URL:

```bash
curl -i https://YOUR-SERVICE.onrender.com/health
```

Expect HTTP 200 and the JSON above. Then, if desired, create an external
cron-job.org job with that direct Render URL, method `GET`, no authentication,
and a 10-minute interval (`*/10 * * * *`). Test it and confirm HTTP 200 in its
execution history. No external scheduler is created by this repository change.
External requests can reduce idle spin-down on Render's free tier, but do not
remove monthly usage limits or guarantee continuous worker operation. See
[Render free-service limits](https://render.com/docs/free).


## Vercel frontend and dedicated Render Seat Watch backend

The Render Docker image copies only the Seat Watch API entry points, their server
and shared dependencies, Prisma schema/client, notification email template, and
monitor startup script. It does not copy `frontend/` or build the website. Next.js
is retained as the API runtime so the existing request/response handlers can be
shared with local development without a separate HTTP adapter.

Render serves only these application endpoints:

- `/health` — public process liveness, independent of settings and storage
- `/api/seat-watch` and its capture, discover, theatres, inspect-url, ingest,
  watch update/delete, check, and simulate subroutes
- `/api/cron/poll-seat-watch` — authenticated polling, also used by the internal loop

Website pages, `/admin`, OTT, regular movie/alert APIs, and other cron endpoints
are absent on Render and return 404. Seat Watch requests and the polling endpoint
still honor shared Redis maintenance and Seat Watch settings. Admin controls stay
on Vercel; Render needs the same Redis configuration but no admin credentials.

Keep the existing Render service, repository-root Docker context, and Dockerfile
path `backend/Dockerfile.seat-watch`. Its image command remains
`npm run start:monitor`; build now runs `npm run build:seat-watch`. No database
migration or service URL change is required for this separation. Set
`FRONTEND_URL` and `SEAT_WATCH_APP_URL` to the public Vercel/custom-domain URL for
notification links. On Vercel, keep `SEAT_WATCH_BACKEND_URL` set to
`https://seat-alerter.onrender.com`. Browser requests keep the Vercel domain;
Vercel proxies Seat Watch APIs internally. Public pages and all other APIs remain
on Vercel. The Render poll loop calls its own cron endpoint directly.

To test the backend locally after building:

```bash
SEAT_WATCH_MONITOR_ENABLED=false PORT=4000 npm run start:monitor
curl -i http://localhost:4000/health
```

Deploying the changed image is required before the existing Render service stops
serving the old full application. No deployment or production setting change is
performed by these source changes.
