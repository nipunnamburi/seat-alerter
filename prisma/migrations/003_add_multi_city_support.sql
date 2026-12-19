-- Additive, non-destructive multi-city migration ("hyderabad" | "bengaluru").
-- Backfills all existing rows with city = 'hyderabad'.

-- 1. District Alert table
ALTER TABLE "Alert"
  ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'hyderabad';

DROP INDEX IF EXISTS "Alert_email_movieId_theatreKey_targetDate_status_key";
CREATE UNIQUE INDEX IF NOT EXISTS "Alert_city_email_movieId_theatreKey_targetDate_status_key"
  ON "Alert" ("city", "email", "movieId", "theatreKey", "targetDate", "status");

CREATE INDEX IF NOT EXISTS "Alert_city_idx"
  ON "Alert" ("city");

CREATE INDEX IF NOT EXISTS "Alert_city_status_movieId_targetDate_idx"
  ON "Alert" ("city", "status", "movieId", "targetDate");

-- 2. District Theatre table
ALTER TABLE "Theatre"
  ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'hyderabad',
  ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION;

DROP INDEX IF EXISTS "Theatre_slug_key";
CREATE UNIQUE INDEX IF NOT EXISTS "Theatre_city_slug_key"
  ON "Theatre" ("city", "slug");

CREATE INDEX IF NOT EXISTS "Theatre_city_idx"
  ON "Theatre" ("city");

CREATE INDEX IF NOT EXISTS "Theatre_city_locality_sortOrder_idx"
  ON "Theatre" ("city", "locality", "sortOrder");

-- 3. District CachedMovie table
ALTER TABLE "CachedMovie"
  ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'hyderabad';

CREATE INDEX IF NOT EXISTS "CachedMovie_city_idx"
  ON "CachedMovie" ("city");

-- 4. BookMyShow bms_alerts table
ALTER TABLE bms_alerts
  ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT 'hyderabad';

DROP INDEX IF EXISTS bms_alerts_email_movie_theatre_date_status_key;
CREATE UNIQUE INDEX IF NOT EXISTS bms_alerts_city_email_movie_theatre_date_status_key
  ON bms_alerts (city, email, movie_id, theatre_key, target_date, status);

CREATE INDEX IF NOT EXISTS bms_alerts_city_idx
  ON bms_alerts (city);

CREATE INDEX IF NOT EXISTS bms_alerts_city_status_movie_date_idx
  ON bms_alerts (city, status, movie_id, target_date);

-- 5. BookMyShow bms_cached_movies table
ALTER TABLE bms_cached_movies
  ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT 'hyderabad';

CREATE INDEX IF NOT EXISTS bms_cached_movies_city_idx
  ON bms_cached_movies (city);

-- 6. BookMyShow bms_theatres table
ALTER TABLE bms_theatres
  ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT 'hyderabad';

ALTER TABLE bms_theatres
  DROP CONSTRAINT IF EXISTS bms_theatres_bms_venue_code_key;
DROP INDEX IF EXISTS bms_theatres_bms_venue_code_key;

CREATE UNIQUE INDEX IF NOT EXISTS bms_theatres_city_bms_venue_code_key
  ON bms_theatres (city, bms_venue_code);

CREATE INDEX IF NOT EXISTS bms_theatres_city_idx
  ON bms_theatres (city);

CREATE INDEX IF NOT EXISTS bms_theatres_city_active_area_idx
  ON bms_theatres (city, is_active, area_or_locality);

CREATE INDEX IF NOT EXISTS bms_theatres_city_locality_sort_idx
  ON bms_theatres (city, locality, sort_order);

-- 7. BookMyShow bms_watch_subscriptions table
ALTER TABLE bms_watch_subscriptions
  ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT 'hyderabad';

CREATE INDEX IF NOT EXISTS bms_watch_subscriptions_city_idx
  ON bms_watch_subscriptions (city);
