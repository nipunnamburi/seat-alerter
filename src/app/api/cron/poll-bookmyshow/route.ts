import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { BmsTicketsOpenedEmail } from "@/emails/BmsTicketsOpenedEmail";
import { formatDateISOToLabel } from "@/lib/alert-mapper";
import { sendSingleEmail } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import { fetchBmsShowsForTheatre } from "@/lib/providers/bookmyshow/client";
import type {
  BmsShowtimeSlot,
  BmsTheatreRecord,
} from "@/lib/providers/bookmyshow/types";

export const maxDuration = 60;

// Dedicated PostgreSQL advisory lock ID isolated from District's codepath.
const BMS_POLL_ADVISORY_LOCK_ID = 90421001;
const POLL_BATCH_CONCURRENCY = 3;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitterMs(min: number, max: number): number {
  return Math.floor(min + Math.random() * (max - min));
}

function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (authHeader.length !== expected.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(authHeader),
    Buffer.from(expected)
  );
}

function buildDedupeKey(
  email: string,
  bmsVenueCode: string,
  movieKey: string,
  showDate: string
): string {
  const raw = `${email.toLowerCase()}|${bmsVenueCode}|${movieKey}|${showDate}`;
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function slotMatchesMovieQuery(
  slot: BmsShowtimeSlot,
  movieQuery: string | null
): boolean {
  if (!movieQuery || !movieQuery.trim()) return true;
  const q = movieQuery.trim().toLowerCase();
  return (
    slot.movieTitle.toLowerCase().includes(q) ||
    slot.movieKey.includes(q.replace(/[^a-z0-9]+/g, "-"))
  );
}

interface TheatreSubscriptionGroup {
  theatre: BmsTheatreRecord;
  subscriptions: {
    id: string;
    email: string;
    movieQuery: string | null;
  }[];
}

async function handlePoll(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = new Date();
  let pollRunId: string | null = null;
  let finalStatus: "ok" | "blocked" | "skipped_locked" | "error" = "ok";
  let finalHttpStatus: number | null = 200;
  let theatresChecked = 0;
  let alertsSent = 0;
  let errorMessage: string | null = null;

  try {
    const createdRun = await prisma.bmsPollRun.create({
      data: {
        startedAt,
        status: "running",
      },
      select: { id: true },
    });
    pollRunId = createdRun.id;
  } catch (runInitErr) {
    console.error("[BMS Cron] Failed to initialize bms_poll_runs row:", runInitErr);
  }

  try {
    // Run inside an interactive transaction so pg_try_advisory_lock and
    // pg_advisory_unlock share the exact same backend connection even via PgBouncer.
    const outcome = await prisma.$transaction(
      async (tx) => {
        const lockRows = await tx.$queryRaw<{ acquired: boolean }[]>`
          SELECT pg_try_advisory_lock(${BMS_POLL_ADVISORY_LOCK_ID}) AS acquired
        `;
        const acquired = Boolean(lockRows[0]?.acquired);

        if (!acquired) {
          return {
            status: "skipped_locked" as const,
            httpStatus: 200,
            theatresChecked: 0,
            alertsSent: 0,
            errorMessage: "Skipped because another BookMyShow poll run holds lock 90421001",
          };
        }

        let localTheatresChecked = 0;
        let localAlertsSent = 0;
        let blockedHttpStatus: number | null = null;
        let blockedReason: string | null = null;

        try {
          const activeSubs = await tx.bmsWatchSubscription.findMany({
            where: {
              isActive: true,
              theatre: { isActive: true },
            },
            include: {
              theatre: true,
            },
            orderBy: { createdAt: "asc" },
          });

          if (activeSubs.length === 0) {
            return {
              status: "ok" as const,
              httpStatus: 200,
              theatresChecked: 0,
              alertsSent: 0,
              errorMessage: null,
            };
          }

          // Deduplicate watched theatres by bms_venue_code
          const groupedByVenue = new Map<string, TheatreSubscriptionGroup>();
          for (const sub of activeSubs) {
            const code = sub.theatre.bmsVenueCode;
            let group = groupedByVenue.get(code);
            if (!group) {
              group = {
                theatre: {
                  id: sub.theatre.id,
                  bmsVenueCode: sub.theatre.bmsVenueCode,
                  name: sub.theatre.name,
                  normalizedName: sub.theatre.normalizedName,
                  areaOrLocality: sub.theatre.areaOrLocality,
                  latitude: sub.theatre.latitude,
                  longitude: sub.theatre.longitude,
                  sourceUrl: sub.theatre.sourceUrl,
                  isActive: sub.theatre.isActive,
                  lastSyncedAt: sub.theatre.lastSyncedAt,
                },
                subscriptions: [],
              };
              groupedByVenue.set(code, group);
            }
            group.subscriptions.push({
              id: sub.id,
              email: sub.email,
              movieQuery: sub.movieQuery,
            });
          }

          const groups = Array.from(groupedByVenue.values());
          const todayISO = new Date().toISOString().slice(0, 10);

          for (let i = 0; i < groups.length; i += POLL_BATCH_CONCURRENCY) {
            const batch = groups.slice(i, i + POLL_BATCH_CONCURRENCY);
            const results = await Promise.all(
              batch.map(async (group) => ({
                group,
                fetchResult: await fetchBmsShowsForTheatre(
                  group.theatre,
                  todayISO
                ),
              }))
            );

            for (const { group, fetchResult } of results) {
              localTheatresChecked += 1;

              if (fetchResult.status === "blocked") {
                blockedHttpStatus = fetchResult.httpStatus;
                blockedReason = fetchResult.reason;
                continue;
              }

              if (fetchResult.status === "error") {
                console.warn(
                  `[BMS Cron] Fetch error for ${group.theatre.bmsVenueCode}: ${fetchResult.reason}`
                );
                continue;
              }

              await tx.bmsTheatre.update({
                where: { id: group.theatre.id },
                data: { lastSyncedAt: new Date() },
              });

              if (fetchResult.shows.length === 0) continue;

              for (const sub of group.subscriptions) {
                const matchedSlots = fetchResult.shows.filter((slot) =>
                  slotMatchesMovieQuery(slot, sub.movieQuery)
                );

                for (const slot of matchedSlots) {
                  const dedupeKey = buildDedupeKey(
                    sub.email,
                    group.theatre.bmsVenueCode,
                    slot.movieKey,
                    slot.showDate
                  );

                  const insertedRows = await tx.$queryRaw<{ id: string }[]>`
                    INSERT INTO bms_alert_dispatches (
                      subscription_id,
                      dedupe_key
                    )
                    VALUES (
                      ${sub.id}::uuid,
                      ${dedupeKey}
                    )
                    ON CONFLICT (dedupe_key) DO NOTHING
                    RETURNING id
                  `;

                  if (insertedRows.length === 0) {
                    continue;
                  }

                  const dispatchId = insertedRows[0].id;
                  const showDateLabel = formatDateISOToLabel(slot.showDate);
                  const bookingUrl =
                    slot.bookingUrl ||
                    group.theatre.sourceUrl ||
                    "https://in.bookmyshow.com/hyderabad/cinemas";

                  const sendResult = await sendSingleEmail({
                    to: sub.email,
                    subject: `[BookMyShow] Tickets Just Opened: ${slot.movieTitle} at ${group.theatre.name} (${showDateLabel})`,
                    react: BmsTicketsOpenedEmail({
                      theatreName: group.theatre.name,
                      areaOrLocality: group.theatre.areaOrLocality,
                      movieTitle: slot.movieTitle,
                      showDateLabel,
                      showTimes: slot.showTimes,
                      format: slot.format,
                      bookingUrl,
                    }),
                  });

                  if (sendResult.sent) {
                    localAlertsSent += 1;
                  } else {
                    // Roll back the dedupe marker so a transient email failure can retry
                    await tx.$executeRaw`
                      DELETE FROM bms_alert_dispatches WHERE id = ${dispatchId}::uuid
                    `;
                  }
                }
              }
            }

            if (i + POLL_BATCH_CONCURRENCY < groups.length) {
              await sleep(jitterMs(200, 450));
            }
          }

          if (blockedHttpStatus !== null && localAlertsSent === 0) {
            return {
              status: "blocked" as const,
              httpStatus: blockedHttpStatus,
              theatresChecked: localTheatresChecked,
              alertsSent: localAlertsSent,
              errorMessage: blockedReason,
            };
          }

          return {
            status: "ok" as const,
            httpStatus: 200,
            theatresChecked: localTheatresChecked,
            alertsSent: localAlertsSent,
            errorMessage: blockedReason,
          };
        } finally {
          await tx
            .$queryRaw`SELECT pg_advisory_unlock(${BMS_POLL_ADVISORY_LOCK_ID})`
            .catch((unlockErr) => {
              console.error("[BMS Cron] Failed to release advisory lock:", unlockErr);
            });
        }
      },
      { maxWait: 5000, timeout: 55000 }
    );

    finalStatus = outcome.status;
    finalHttpStatus = outcome.httpStatus;
    theatresChecked = outcome.theatresChecked;
    alertsSent = outcome.alertsSent;
    errorMessage = outcome.errorMessage;

    return NextResponse.json({
      status: finalStatus,
      httpStatus: finalHttpStatus,
      theatresChecked,
      alertsSent,
      errorMessage,
    });
  } catch (error) {
    finalStatus = "error";
    finalHttpStatus = 500;
    errorMessage =
      error instanceof Error ? error.message : "BookMyShow poll run failed";
    console.error("[BMS Cron] Poll error:", error);

    return NextResponse.json(
      {
        status: finalStatus,
        theatresChecked,
        alertsSent,
        error: errorMessage,
      },
      { status: 500 }
    );
  } finally {
    if (pollRunId) {
      await prisma.bmsPollRun
        .update({
          where: { id: pollRunId },
          data: {
            finishedAt: new Date(),
            status: finalStatus,
            httpStatus: finalHttpStatus,
            theatresChecked,
            alertsSent,
            errorMessage,
          },
        })
        .catch((logErr) => {
          console.error("[BMS Cron] Failed to finalize bms_poll_runs row:", logErr);
        });
    }
  }
}

export async function GET(request: NextRequest) {
  return handlePoll(request);
}

export async function POST(request: NextRequest) {
  return handlePoll(request);
}
