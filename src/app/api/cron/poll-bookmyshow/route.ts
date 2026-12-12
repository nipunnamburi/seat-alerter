import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { BmsTicketsOpenedEmail } from "@/emails/BmsTicketsOpenedEmail";
import { formatDateISOToLabel } from "@/lib/alert-mapper";
import { sendSingleEmail } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import {
  fetchBmsHyderabadDirectory,
  fetchBmsShowsForTheatre,
} from "@/lib/providers/bookmyshow/client";
import type {
  BmsShowtimeSlot,
  BmsTheatreRecord,
} from "@/lib/providers/bookmyshow/types";
import { redis } from "@/lib/redis";

export const maxDuration = 60;

// Dedicated PostgreSQL advisory lock ID isolated from District's codepath.
const BMS_POLL_ADVISORY_LOCK_ID = 90421001;
const BMS_REDIS_LOCK_KEY = "bms_poll_lock";
const POLL_BATCH_CONCURRENCY = 3;
const RUN_TIME_BUDGET_MS = 45_000;
const BMS_GENERIC_CINEMAS_URL = "https://in.bookmyshow.com/hyderabad/cinemas";

const globalForBmsLock = globalThis as unknown as {
  bmsLockPrisma: PrismaClient | undefined;
};

function withSingleConnectionParam(url: string): string {
  const sep = url.includes("?") ? "&" : "?";
  if (url.includes("connection_limit=")) return url;
  return `${url}${sep}connection_limit=1`;
}

function getBmsAdvisoryLockClient(): {
  client: PrismaClient;
  isDirectSession: boolean;
} {
  const directUrl = process.env.DIRECT_URL?.trim();
  const dbUrl = process.env.DATABASE_URL?.trim() ?? "";

  if (directUrl) {
    if (!globalForBmsLock.bmsLockPrisma) {
      globalForBmsLock.bmsLockPrisma = new PrismaClient({
        datasources: { db: { url: withSingleConnectionParam(directUrl) } },
        log: ["error"],
      });
    }
    return { client: globalForBmsLock.bmsLockPrisma, isDirectSession: true };
  }

  const isPgBouncer = dbUrl.includes("pgbouncer=true");
  if (!isPgBouncer && dbUrl) {
    if (!globalForBmsLock.bmsLockPrisma) {
      globalForBmsLock.bmsLockPrisma = new PrismaClient({
        datasources: { db: { url: withSingleConnectionParam(dbUrl) } },
        log: ["error"],
      });
    }
    return { client: globalForBmsLock.bmsLockPrisma, isDirectSession: true };
  }

  return { client: prisma, isDirectSession: false };
}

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

interface TheatreDateGroup {
  theatre: BmsTheatreRecord;
  targetDate: string;
  subscriptions: {
    id: string;
    email: string;
    movieQuery: string | null;
    targetDate: string | null;
  }[];
}

async function handlePoll(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = new Date();
  const startedMs = startedAt.getTime();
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

  const { client: lockClient, isDirectSession } = getBmsAdvisoryLockClient();
  let lockAcquired = false;
  let redisLockAcquired = false;

  try {
    if (isDirectSession) {
      const lockRows = await lockClient.$queryRaw<{ acquired: boolean }[]>`
        SELECT pg_try_advisory_lock(${BMS_POLL_ADVISORY_LOCK_ID}) AS acquired
      `;
      lockAcquired = Boolean(lockRows[0]?.acquired);
    } else if (redis) {
      const res = await redis.set(BMS_REDIS_LOCK_KEY, "1", { nx: true, ex: 60 });
      redisLockAcquired = res === "OK";
      lockAcquired = redisLockAcquired;
    } else {
      const lockRows = await lockClient.$queryRaw<{ acquired: boolean }[]>`
        SELECT pg_try_advisory_lock(${BMS_POLL_ADVISORY_LOCK_ID}) AS acquired
      `;
      lockAcquired = Boolean(lockRows[0]?.acquired);
    }

    if (!lockAcquired) {
      finalStatus = "skipped_locked";
      finalHttpStatus = 200;
      errorMessage =
        "Skipped because another BookMyShow poll run holds lock 90421001";

      return NextResponse.json({
        status: finalStatus,
        httpStatus: finalHttpStatus,
        theatresChecked: 0,
        alertsSent: 0,
        errorMessage,
      });
    }

    const activeSubs = await prisma.bmsWatchSubscription.findMany({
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
      return NextResponse.json({
        status: "ok",
        httpStatus: 200,
        theatresChecked: 0,
        alertsSent: 0,
      });
    }

    // Best-effort discovery of exact BMS venue URLs when theatres still point at the generic directory URL
    const needsDiscovery = activeSubs.some(
      (s) =>
        !s.theatre.sourceUrl ||
        s.theatre.sourceUrl === BMS_GENERIC_CINEMAS_URL
    );

    if (needsDiscovery) {
      const dirResult = await fetchBmsHyderabadDirectory();
      if (dirResult.status === "ok" && dirResult.venues.length > 0) {
        for (const sub of activeSubs) {
          if (
            sub.theatre.sourceUrl &&
            sub.theatre.sourceUrl !== BMS_GENERIC_CINEMAS_URL
          ) {
            continue;
          }
          const matched = dirResult.venues.find(
            (v) =>
              v.normalizedName === sub.theatre.normalizedName ||
              v.normalizedName.includes(sub.theatre.normalizedName) ||
              sub.theatre.normalizedName.includes(v.normalizedName)
          );
          if (matched) {
            sub.theatre.sourceUrl = matched.venueUrl;
            await prisma.bmsTheatre
              .update({
                where: { id: sub.theatre.id },
                data: { sourceUrl: matched.venueUrl },
              })
              .catch(() => {});
          }
        }
      }
    }

    const todayISO = new Date().toISOString().slice(0, 10);

    // Deduplicate watched pairs by (bms_venue_code, targetDate)
    const groupedByVenueDate = new Map<string, TheatreDateGroup>();
    for (const sub of activeSubs) {
      const targetDate =
        sub.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(sub.targetDate)
          ? sub.targetDate
          : todayISO;
      const key = `${sub.theatre.bmsVenueCode}::${targetDate}`;
      let group = groupedByVenueDate.get(key);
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
          targetDate,
          subscriptions: [],
        };
        groupedByVenueDate.set(key, group);
      }
      group.subscriptions.push({
        id: sub.id,
        email: sub.email,
        movieQuery: sub.movieQuery,
        targetDate: sub.targetDate,
      });
    }

    const groups = Array.from(groupedByVenueDate.values());
    let blockedHttpStatus: number | null = null;
    let blockedReason: string | null = null;

    for (let i = 0; i < groups.length; i += POLL_BATCH_CONCURRENCY) {
      if (Date.now() - startedMs > RUN_TIME_BUDGET_MS) {
        console.warn("[BMS Cron] Reached 45s run time budget; stopping early.");
        break;
      }

      const batch = groups.slice(i, i + POLL_BATCH_CONCURRENCY);
      const results = await Promise.all(
        batch.map(async (group) => ({
          group,
          fetchResult: await fetchBmsShowsForTheatre(
            group.theatre,
            group.targetDate
          ),
        }))
      );

      for (const { group, fetchResult } of results) {
        theatresChecked += 1;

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

        await prisma.bmsTheatre
          .update({
            where: { id: group.theatre.id },
            data: { lastSyncedAt: new Date() },
          })
          .catch(() => {});

        if (fetchResult.shows.length === 0) continue;

        for (const sub of group.subscriptions) {
          const matchedSlots = fetchResult.shows.filter(
            (slot) =>
              slotMatchesMovieQuery(slot, sub.movieQuery) &&
              (!sub.targetDate || slot.showDate === sub.targetDate)
          );

          for (const slot of matchedSlots) {
            const dedupeKey = buildDedupeKey(
              sub.email,
              group.theatre.bmsVenueCode,
              slot.movieKey,
              slot.showDate
            );

            const insertedRows = await prisma.$queryRaw<{ id: string }[]>`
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
              BMS_GENERIC_CINEMAS_URL;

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
              alertsSent += 1;
            } else {
              // Remove dedupe marker so a transient email error can retry next run
              await prisma.$executeRaw`
                DELETE FROM bms_alert_dispatches WHERE id = ${dispatchId}::uuid
              `.catch(() => {});
            }
          }
        }
      }

      if (i + POLL_BATCH_CONCURRENCY < groups.length) {
        await sleep(jitterMs(200, 450));
      }
    }

    if (blockedHttpStatus !== null && alertsSent === 0) {
      finalStatus = "blocked";
      finalHttpStatus = blockedHttpStatus;
      errorMessage = blockedReason;
    } else {
      finalStatus = "ok";
      finalHttpStatus = 200;
      errorMessage = blockedReason;
    }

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
    if (lockAcquired) {
      if (redisLockAcquired && redis) {
        await redis.del(BMS_REDIS_LOCK_KEY).catch(() => {});
      } else {
        await lockClient
          .$queryRaw`SELECT pg_advisory_unlock(${BMS_POLL_ADVISORY_LOCK_ID})`
          .catch((unlockErr) => {
            console.error("[BMS Cron] Failed to release advisory lock:", unlockErr);
          });
      }
    }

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
