-- Additive, idempotent migration for third-weekend movie auto-archival.
-- Safe to run against existing Supabase/PostgreSQL databases without dropping any data.

-- District movie table ("CachedMovie")
ALTER TABLE "CachedMovie"
  ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "archiveReason" TEXT,
  ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "activeTheatreCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "keepActiveOverride" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "CachedMovie_archivedAt_expiresAt_idx"
  ON "CachedMovie" ("archivedAt", "expiresAt");

-- Partial index for fast active-catalog lookups
CREATE INDEX IF NOT EXISTS "CachedMovie_active_expiresAt_idx"
  ON "CachedMovie" ("expiresAt")
  WHERE "archivedAt" IS NULL;

-- Isolated BookMyShow movie table (bms_cached_movies)
ALTER TABLE bms_cached_movies
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archive_reason TEXT,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS active_theatre_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS keep_active_override BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS bms_cached_movies_archived_at_expires_at_idx
  ON bms_cached_movies (archived_at, expires_at);

CREATE INDEX IF NOT EXISTS bms_cached_movies_active_expires_at_idx
  ON bms_cached_movies (expires_at)
  WHERE archived_at IS NULL;
