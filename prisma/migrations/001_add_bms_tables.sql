-- Isolated BookMyShow (BMS) tables for seat-alerter.
-- Safe to run idempotently; does not alter any existing District tables.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS bms_theatres (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bms_venue_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  area_or_locality TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  source_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bms_theatres_active_area_idx
  ON bms_theatres (is_active, area_or_locality);

CREATE INDEX IF NOT EXISTS bms_theatres_normalized_name_idx
  ON bms_theatres (normalized_name);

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

-- Expression unique index preventing duplicate subscriptions (null movie_query treated as '')
CREATE UNIQUE INDEX IF NOT EXISTS bms_watch_subscriptions_email_theatre_movie_uidx
  ON bms_watch_subscriptions (email, bms_theatre_id, COALESCE(movie_query, ''));

CREATE TABLE IF NOT EXISTS bms_alert_dispatches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID NOT NULL REFERENCES bms_watch_subscriptions(id) ON DELETE CASCADE,
  dedupe_key TEXT NOT NULL UNIQUE,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bms_alert_dispatches_subscription_idx
  ON bms_alert_dispatches (subscription_id);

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
