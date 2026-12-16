-- Isolated BookMyShow (BMS) tables for seat-alerter.
-- Replicates District's Alert, Theatre, and CachedMovie table format under bms_* names,
-- while preserving bms_watch_subscriptions, bms_alert_dispatches, and bms_poll_runs.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE "BmsAlertStatus" AS ENUM ('MONITORING', 'TRIGGERED_CLOSED', 'CANCELLED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "BmsMovieBookingStatus" AS ENUM ('COMING_SOON', 'BOOKINGS_OPEN', 'LIMITED_SHOWS');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS bms_theatres (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bms_venue_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  area_or_locality TEXT,
  locality TEXT NOT NULL DEFAULT 'SINGLE_SCREEN',
  locality_label TEXT NOT NULL DEFAULT 'Single Screens & Iconic 70MM Theatres',
  venue_type TEXT NOT NULL DEFAULT 'SINGLE_SCREEN',
  sort_order INTEGER NOT NULL DEFAULT 0,
  format_tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  keywords TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  source_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE bms_theatres
  ADD COLUMN IF NOT EXISTS locality TEXT NOT NULL DEFAULT 'SINGLE_SCREEN',
  ADD COLUMN IF NOT EXISTS locality_label TEXT NOT NULL DEFAULT 'Single Screens & Iconic 70MM Theatres',
  ADD COLUMN IF NOT EXISTS venue_type TEXT NOT NULL DEFAULT 'SINGLE_SCREEN',
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS format_tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS keywords TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS bms_theatres_active_area_idx
  ON bms_theatres (is_active, area_or_locality);

CREATE INDEX IF NOT EXISTS bms_theatres_locality_sort_idx
  ON bms_theatres (locality, sort_order);

CREATE INDEX IF NOT EXISTS bms_theatres_normalized_name_idx
  ON bms_theatres (normalized_name);

-- Exact replica of District's Alert table under bms_alerts
CREATE TABLE IF NOT EXISTS bms_alerts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  movie_id TEXT NOT NULL,
  movie_title TEXT NOT NULL,
  theatre_ids TEXT[] NOT NULL,
  theatre_names TEXT[] NOT NULL,
  theatre_key TEXT NOT NULL DEFAULT '',
  target_date TEXT NOT NULL,
  status "BmsAlertStatus" NOT NULL DEFAULT 'MONITORING',
  manage_token TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  triggered_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS bms_alerts_email_movie_theatre_date_status_key
  ON bms_alerts (email, movie_id, theatre_key, target_date, status);

CREATE INDEX IF NOT EXISTS bms_alerts_email_idx
  ON bms_alerts (email);

CREATE INDEX IF NOT EXISTS bms_alerts_status_movie_date_idx
  ON bms_alerts (status, movie_id, target_date);

-- Exact replica of District's CachedMovie table under bms_cached_movies
CREATE TABLE IF NOT EXISTS bms_cached_movies (
  id TEXT PRIMARY KEY,
  bms_slug TEXT NOT NULL UNIQUE,
  bms_url TEXT NOT NULL DEFAULT 'https://in.bookmyshow.com/explore/movies-hyderabad',
  title TEXT NOT NULL,
  language TEXT NOT NULL,
  poster_url TEXT,
  release_date TIMESTAMPTZ,
  booking_status "BmsMovieBookingStatus" NOT NULL DEFAULT 'COMING_SOON',
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_new_arrival BOOLEAN NOT NULL DEFAULT true,
  active_alert_count INTEGER NOT NULL DEFAULT 0,
  release_label TEXT NOT NULL DEFAULT '',
  poster_gradient TEXT NOT NULL DEFAULT 'from-zinc-900 via-zinc-900 to-zinc-950'
);

CREATE INDEX IF NOT EXISTS bms_cached_movies_first_seen_idx
  ON bms_cached_movies (first_seen_at);

CREATE INDEX IF NOT EXISTS bms_cached_movies_status_updated_idx
  ON bms_cached_movies (booking_status, last_updated_at);

CREATE INDEX IF NOT EXISTS bms_cached_movies_release_date_idx
  ON bms_cached_movies (release_date);

-- Legacy / granular subscription table (kept isolated and intact)
CREATE TABLE IF NOT EXISTS bms_watch_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  bms_theatre_id UUID NOT NULL REFERENCES bms_theatres(id) ON DELETE CASCADE,
  movie_query TEXT,
  target_date TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE bms_watch_subscriptions
  ADD COLUMN IF NOT EXISTS target_date TEXT;

CREATE INDEX IF NOT EXISTS bms_watch_subscriptions_email_idx
  ON bms_watch_subscriptions (email);

CREATE INDEX IF NOT EXISTS bms_watch_subscriptions_theatre_idx
  ON bms_watch_subscriptions (bms_theatre_id);

CREATE INDEX IF NOT EXISTS bms_watch_subscriptions_active_theatre_idx
  ON bms_watch_subscriptions (is_active, bms_theatre_id);

CREATE UNIQUE INDEX IF NOT EXISTS bms_watch_subscriptions_email_theatre_movie_uidx
  ON bms_watch_subscriptions (email, bms_theatre_id, COALESCE(movie_query, ''));

CREATE TABLE IF NOT EXISTS bms_alert_dispatches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID REFERENCES bms_watch_subscriptions(id) ON DELETE CASCADE,
  bms_alert_id TEXT REFERENCES bms_alerts(id) ON DELETE CASCADE,
  dedupe_key TEXT NOT NULL UNIQUE,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE bms_alert_dispatches
  ALTER COLUMN subscription_id DROP NOT NULL;

ALTER TABLE bms_alert_dispatches
  ADD COLUMN IF NOT EXISTS bms_alert_id TEXT REFERENCES bms_alerts(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS bms_alert_dispatches_subscription_idx
  ON bms_alert_dispatches (subscription_id);

CREATE INDEX IF NOT EXISTS bms_alert_dispatches_alert_idx
  ON bms_alert_dispatches (bms_alert_id);

CREATE TABLE IF NOT EXISTS bms_poll_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL,
  http_status INTEGER,
  theatres_checked INTEGER NOT NULL DEFAULT 0,
  alerts_sent INTEGER NOT NULL DEFAULT 0,
  error_message TEXT
);

CREATE INDEX IF NOT EXISTS bms_poll_runs_started_at_desc_idx
  ON bms_poll_runs (started_at DESC);
