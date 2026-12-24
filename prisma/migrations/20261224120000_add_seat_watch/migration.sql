-- CreateTable
CREATE TABLE "seat_watches" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "source_url" TEXT NOT NULL,
    "movie_title" TEXT NOT NULL,
    "language" TEXT,
    "venue_name" TEXT NOT NULL,
    "screen" TEXT,
    "show_date" TEXT NOT NULL,
    "show_time_ist" TEXT NOT NULL,
    "target_rows" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "target_seats" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "seat_range" TEXT,
    "min_consecutive" INTEGER NOT NULL DEFAULT 1,
    "watch_holds" BOOLEAN NOT NULL DEFAULT true,
    "last_checked_at" TIMESTAMP(3),
    "last_status" TEXT NOT NULL DEFAULT 'WATCHING',
    "last_error" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seat_watches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seat_snapshots" (
    "id" TEXT NOT NULL,
    "watch_id" TEXT NOT NULL,
    "seat_states" JSONB NOT NULL,
    "available_history" JSONB,
    "total_seats" INTEGER NOT NULL,
    "available_count" INTEGER NOT NULL,
    "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seat_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seat_alert_logs" (
    "id" TEXT NOT NULL,
    "watch_id" TEXT NOT NULL,
    "seat_ids" TEXT[],
    "trigger_reason" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cooldown_until" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seat_alert_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "seat_watches_email_idx" ON "seat_watches"("email");

-- CreateIndex
CREATE INDEX "seat_watches_is_active_last_checked_at_idx" ON "seat_watches"("is_active", "last_checked_at");

-- CreateIndex
CREATE INDEX "seat_watches_platform_city_idx" ON "seat_watches"("platform", "city");

-- CreateIndex
CREATE INDEX "seat_snapshots_watch_id_captured_at_idx" ON "seat_snapshots"("watch_id", "captured_at" DESC);

-- CreateIndex
CREATE INDEX "seat_alert_logs_watch_id_sent_at_idx" ON "seat_alert_logs"("watch_id", "sent_at" DESC);

-- CreateIndex
CREATE INDEX "seat_alert_logs_dedupe_key_idx" ON "seat_alert_logs"("dedupe_key");

-- AddForeignKey
ALTER TABLE "seat_snapshots" ADD CONSTRAINT "seat_snapshots_watch_id_fkey" FOREIGN KEY ("watch_id") REFERENCES "seat_watches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seat_alert_logs" ADD CONSTRAINT "seat_alert_logs_watch_id_fkey" FOREIGN KEY ("watch_id") REFERENCES "seat_watches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
