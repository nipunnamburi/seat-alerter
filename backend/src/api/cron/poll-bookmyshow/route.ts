import { getSiteSettings } from "@/backend/lib/admin/settings";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { Receiver } from "@upstash/qstash";
import { ANY_THEATRE_ID } from "@/shared/data/district-theatres";
import { BmsTicketsOpenedEmail } from "@/backend/emails/BmsTicketsOpenedEmail";
import { extractLanguageFromMovieId } from "@/backend/emails/TicketAlertEmail";
import { formatDateISOToLabel } from "@/backend/lib/alert-mapper";
import { getCityConfig, parseCityCode, type CityCode } from "@/shared/lib/cities";
import { sendSingleEmail } from "@/backend/lib/mailer";
import {
  batchUpdateBmsTheatreCounts,
  runBmsMovieExpirySweep,
} from "@/backend/lib/movie-expiry-sweep";
import { prisma } from "@/backend/lib/prisma";
import {
  fetchBmsHyderabadDirectory,
  fetchBmsShowsForTheatre,
} from "@/backend/lib/providers/bookmyshow/client";
import {
  findBmsCachedMovieByTitle,
  syncBmsMovies,
} from "@/backend/lib/providers/bookmyshow/movies";
import type {
  BmsShowtimeSlot,
  BmsTheatreRecord,
} from "@/backend/lib/providers/bookmyshow/types";
import {
  canSendDailyEmails,
  redis,
} from "@/backend/lib/redis";
import { APP_URL } from "@/backend/lib/resend";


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

async function isAuthorizedCronRequest(
  request: NextRequest,
  rawBody: string
): Promise<boolean> {
  const secret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization") ?? "";

  if (secret) {
    const expected = `Bearer ${secret}`;
    if (
      authHeader.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(authHeader), Buffer.from(expected))
    ) {
      return true;
    }
  }

  const signature = request.headers.get("upstash-signature");
  const currentKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextKey = process.env.QSTASH_NEXT_SIGNING_KEY;

  if (signature && currentKey && nextKey) {
    try {
      const receiver = new Receiver({
        currentSigningKey: currentKey,
        nextSigningKey: nextKey,
      });
      return await receiver.verify({
        signature,
        body: rawBody,
      });
    } catch {
      return false;
    }
  }

  return false;
}

function cleanMovieTitleForMatch(title: string): string {
  return title
    .replace(/\s*\([^()]+\)\s*$/, "")
    .trim()
    .toLowerCase();
}

function slotMatchesAlertMovie(
  slot: BmsShowtimeSlot,
  alertMovieTitle: string
): boolean {
  const query = cleanMovieTitleForMatch(alertMovieTitle);
  return Boolean(query) && cleanMovieTitleForMatch(slot.movieTitle) === query;
}

async function handlePoll(request: NextRequest) {
  const rawBody = request.method === "POST" ? await request.text() : "";
  if (!(await isAuthorizedCronRequest(request, rawBody))) {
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

    // Sync BookMyShow Hyderabad movie catalog (5-minute Redis throttle)
    let moviesSyncInfo = {
      synced: false,
      source: "NONE",
      count: 0,
      purgedCount: 0,
    };
    try {
      const syncResult = await syncBmsMovies();
      moviesSyncInfo = {
        synced: syncResult.synced,
        source: syncResult.source,
        count: syncResult.count,
        purgedCount: syncResult.purgedCount,
      };
    } catch (syncErr) {
      console.error("[BMS Cron] syncBmsMovies failed:", syncErr);
    }

    const siteSettings = await getSiteSettings();
    const monitoringAlerts = await prisma.bmsAlert.findMany({
      where: { status: "MONITORING", city: { in: (["hyderabad", "bengaluru"] as const).filter(city => siteSettings.cities[city].bookmyshow) } },
      orderBy: { createdAt: "asc" },
    });

    if (monitoringAlerts.length === 0) {
      const expirySweep = await runBmsMovieExpirySweep(new Date());
      return NextResponse.json({
        status: "ok",
        httpStatus: 200,
        theatresChecked: 0,
        alertsSent: 0,
        moviesSync: moviesSyncInfo,
        expirySweep,
      });
    }

    // Auto-resolve custom-* / tmdb-* alerts against bms_cached_movies
    const hasUnresolved = monitoringAlerts.some(
      (a) => a.movieId.startsWith("custom-") || a.movieId.startsWith("tmdb-")
    );
    if (hasUnresolved) {
      const cachedMovies = await prisma.bmsCachedMovie.findMany({
        select: { bmsSlug: true, title: true, language: true },
      });
      for (const alert of monitoringAlerts) {
        if (
          !alert.movieId.startsWith("custom-") &&
          !alert.movieId.startsWith("tmdb-")
        ) {
          continue;
        }
        const matched = findBmsCachedMovieByTitle(
          alert.movieTitle,
          cachedMovies
        );
        if (!matched) continue;
        const dup = await prisma.bmsAlert.findFirst({
          where: {
            id: { not: alert.id },
            city: alert.city,
            email: alert.email,
            movieId: matched.bmsSlug,
            theatreKey: alert.theatreKey,
            targetDate: alert.targetDate,
            status: "MONITORING",
          },
        });
        if (!dup) {
          await prisma.bmsAlert.update({
            where: { id: alert.id },
            data: { movieId: matched.bmsSlug },
          });
          alert.movieId = matched.bmsSlug;
        }
      }
    }

    const allActiveTheatres = await prisma.bmsTheatre.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });

    const theatresByCity = new Map<CityCode, BmsTheatreRecord[]>();
    const theatreByCityAndKey = new Map<CityCode, Map<string, BmsTheatreRecord>>();
    for (const t of allActiveTheatres) {
      const city = parseCityCode(t.city);
      let list = theatresByCity.get(city);
      if (!list) {
        list = [];
        theatresByCity.set(city, list);
      }
      list.push(t);

      let lookup = theatreByCityAndKey.get(city);
      if (!lookup) {
        lookup = new Map();
        theatreByCityAndKey.set(city, lookup);
      }
      lookup.set(t.bmsVenueCode, t);
      lookup.set(`bms-${t.bmsVenueCode}`, t);
      lookup.set(t.normalizedName, t);
    }

    // Build deduplicated (city, venueCode, targetDate) fetch jobs across all MONITORING bms_alerts
    const fetchJobs = new Map<
      string,
      {
        city: CityCode;
        theatre: BmsTheatreRecord;
        targetDate: string;
        alerts: typeof monitoringAlerts;
      }
    >();

    for (const alert of monitoringAlerts) {
      const city = parseCityCode(alert.city);
      const cityTheatres = theatresByCity.get(city) ?? [];
      const cityLookup = theatreByCityAndKey.get(city) ?? new Map();

      const targetVenues = alert.theatreIds.includes(ANY_THEATRE_ID)
        ? cityTheatres
        : alert.theatreIds
            .map(
              (code) =>
                cityLookup.get(code) ||
                cityLookup.get(code.replace(/^bms-/, ""))
            )
            .filter((t): t is BmsTheatreRecord => Boolean(t));

      for (const theatre of targetVenues) {
        const key = `${city}::${theatre.bmsVenueCode}::${alert.targetDate}`;
        let job = fetchJobs.get(key);
        if (!job) {
          job = { city, theatre, targetDate: alert.targetDate, alerts: [] };
          fetchJobs.set(key, job);
        }
        job.alerts.push(alert);
      }
    }

    // Best-effort city-isolated discovery of exact BMS venue URLs when any targeted theatre uses a generic URL
    const citiesNeedingDiscovery = new Set<CityCode>();
    for (const job of fetchJobs.values()) {
      const genericCityUrl = `https://in.bookmyshow.com/${getCityConfig(job.city).bmsCitySlug}/cinemas`;
      if (
        !job.theatre.sourceUrl ||
        job.theatre.sourceUrl === BMS_GENERIC_CINEMAS_URL ||
        job.theatre.sourceUrl === genericCityUrl
      ) {
        citiesNeedingDiscovery.add(job.city);
      }
    }

    for (const city of citiesNeedingDiscovery) {
      const genericCityUrl = `https://in.bookmyshow.com/${getCityConfig(city).bmsCitySlug}/cinemas`;
      const dirResult = await fetchBmsHyderabadDirectory(city);
      if (dirResult.status === "ok" && dirResult.venues.length > 0) {
        for (const job of fetchJobs.values()) {
          if (job.city !== city) continue;
          if (
            job.theatre.sourceUrl &&
            job.theatre.sourceUrl !== BMS_GENERIC_CINEMAS_URL &&
            job.theatre.sourceUrl !== genericCityUrl
          ) {
            continue;
          }
          const matched = dirResult.venues.find(
            (v) =>
              v.normalizedName === job.theatre.normalizedName ||
              v.normalizedName.includes(job.theatre.normalizedName) ||
              job.theatre.normalizedName.includes(v.normalizedName)
          );
          if (matched) {
            job.theatre.sourceUrl = matched.venueUrl;
            await prisma.bmsTheatre
              .update({
                where: { id: job.theatre.id },
                data: { sourceUrl: matched.venueUrl },
              })
              .catch(() => {});
          }
        }
      }
    }

    const jobs = Array.from(fetchJobs.values()).sort((a, b) =>
      a.city.localeCompare(b.city) ||
      a.theatre.bmsVenueCode.localeCompare(b.theatre.bmsVenueCode) ||
      a.targetDate.localeCompare(b.targetDate)
    );
    // Resume after the number of jobs already attempted across completed runs.
    const history = await prisma.bmsPollRun.aggregate({ _sum: { theatresChecked: true } });
    const offset = (history._sum.theatresChecked ?? 0) % Math.max(1, jobs.length);
    const jobsList = jobs.slice(offset).concat(jobs.slice(0, offset));
    const closedAlertIds = new Set<string>();
    const bmsVenuesByMovieTitle = new Map<string, Set<string>>();
    let blockedHttpStatus: number | null = null;
    let blockedReason: string | null = null;

    for (let i = 0; i < jobsList.length; i += POLL_BATCH_CONCURRENCY) {
      if (Date.now() - startedMs > RUN_TIME_BUDGET_MS) {
        console.warn("[BMS Cron] Reached 45s run time budget; stopping early.");
        break;
      }

      const batch = jobsList.slice(i, i + POLL_BATCH_CONCURRENCY);
      // Record the batch before network I/O so a platform timeout still advances the cursor.
      theatresChecked += batch.length;
      if (pollRunId) {
        await prisma.bmsPollRun.update({ where: { id: pollRunId }, data: { theatresChecked } });
      }
      const results = await Promise.all(
        batch.map(async (job) => ({
          job,
          fetchResult: await fetchBmsShowsForTheatre(
            job.theatre,
            job.targetDate,
            job.city
          ),
        }))
      );

      for (const { job, fetchResult } of results) {
        if (fetchResult.status === "blocked") {
          blockedHttpStatus = fetchResult.httpStatus;
          blockedReason = fetchResult.reason;
          continue;
        }

        if (fetchResult.status === "error") {
          console.warn(
            `[BMS Cron] Fetch error for ${job.theatre.bmsVenueCode}: ${fetchResult.reason}`
          );
          continue;
        }

        await prisma.bmsTheatre
          .update({
            where: { id: job.theatre.id },
            data: { lastSyncedAt: new Date() },
          })
          .catch(() => {});

        if (fetchResult.shows.length === 0) continue;

        for (const slot of fetchResult.shows) {
          const key = cleanMovieTitleForMatch(slot.movieTitle);
          if (!key) continue;
          let venues = bmsVenuesByMovieTitle.get(key);
          if (!venues) {
            venues = new Set<string>();
            bmsVenuesByMovieTitle.set(key, venues);
          }
          venues.add(job.theatre.bmsVenueCode);
        }

        for (const alert of job.alerts) {
          if (closedAlertIds.has(alert.id)) continue;

          const matchedSlot = fetchResult.shows.find(
            (slot) =>
              slotMatchesAlertMovie(slot, alert.movieTitle) &&
              slot.showDate === alert.targetDate
          );
          if (!matchedSlot) continue;

          if (!(await canSendDailyEmails(1))) {
            continue;
          }

          const dedupeKey = `alert:${alert.id}`;

          const insertedRows = await prisma.$queryRaw<{ id: string }[]>`
            INSERT INTO bms_alert_dispatches (
              bms_alert_id,
              dedupe_key
            )
            VALUES (
              ${alert.id},
              ${dedupeKey}
            )
            ON CONFLICT (dedupe_key) DO NOTHING
            RETURNING id
          `;

          if (insertedRows.length === 0) {
            continue;
          }

          const dispatchId = insertedRows[0].id;
          const showDateLabel = formatDateISOToLabel(matchedSlot.showDate);
          const cityConfig = getCityConfig(alert.city);
          const language = extractLanguageFromMovieId(alert.movieId);
          const bookingUrl =
            matchedSlot.bookingUrl ||
            job.theatre.sourceUrl ||
            (cityConfig.code === "bengaluru"
              ? "https://in.bookmyshow.com/bengaluru/cinemas"
              : BMS_GENERIC_CINEMAS_URL);
          const manageUrl = `${APP_URL}/bookmyshow-theatres?city=${encodeURIComponent(
            cityConfig.code
          )}&manageEmail=${encodeURIComponent(
            alert.email
          )}&token=${encodeURIComponent(alert.manageToken)}`;

          const sendResult = await sendSingleEmail({
            to: alert.email,
            subject: `[BookMyShow] Tickets Just Opened (${cityConfig.label}): ${alert.movieTitle} at ${job.theatre.name} (${showDateLabel})`,
            react: BmsTicketsOpenedEmail({
              city: cityConfig.label,
              theatreName: job.theatre.name,
              areaOrLocality: job.theatre.areaOrLocality,
              movieTitle: alert.movieTitle,
              language,
              showDateLabel,
              showTimes: matchedSlot.showTimes,
              format: matchedSlot.format,
              bookingUrl,
              manageUrl,
            }),
          });

          if (sendResult.sent) {
            alertsSent += 1;
            closedAlertIds.add(alert.id);

            await prisma.$transaction(async (tx) => {
              await tx.bmsAlert.deleteMany({
                where: {
                  id: { not: alert.id },
                  city: alert.city,
                  email: alert.email,
                  movieId: alert.movieId,
                  theatreKey: alert.theatreKey,
                  targetDate: alert.targetDate,
                  status: "TRIGGERED_CLOSED",
                },
              });

              const closed = await tx.bmsAlert.updateMany({
                where: { id: alert.id, status: "MONITORING" },
                data: {
                  status: "TRIGGERED_CLOSED",
                  triggeredAt: new Date(),
                },
              });
              if (closed.count) {
                await tx.bmsCachedMovie.updateMany({
                  where: { bmsSlug: alert.movieId, activeAlertCount: { gt: 0 } },
                  data: { activeAlertCount: { decrement: 1 } },
                });
              }
            });
          } else {
            await prisma.$executeRaw`
              DELETE FROM bms_alert_dispatches WHERE id = ${dispatchId}::uuid
            `.catch(() => {});
          }
        }
      }

      if (i + POLL_BATCH_CONCURRENCY < jobsList.length) {
        await sleep(jitterMs(200, 450));
      }
    }

    // Update observed BMS active theatre counts (strictly inside bms_cached_movies) and sweep
    if (bmsVenuesByMovieTitle.size > 0) {
      const bmsMovies = await prisma.bmsCachedMovie.findMany({
        select: { bmsSlug: true, title: true, language: true },
      });
      const countsBySlug = new Map<string, number>();
      for (const [movieTitleKey, venueCodes] of bmsVenuesByMovieTitle.entries()) {
        const matched = findBmsCachedMovieByTitle(movieTitleKey, bmsMovies);
        if (!matched) continue;
        const prev = countsBySlug.get(matched.bmsSlug) ?? 0;
        if (venueCodes.size > prev) {
          countsBySlug.set(matched.bmsSlug, venueCodes.size);
        }
      }
      await batchUpdateBmsTheatreCounts(countsBySlug).catch((err) =>
        console.error("[BMS Cron] Failed updating BMS theatre counts:", err)
      );
    }
    const expirySweep = await runBmsMovieExpirySweep(new Date());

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
      moviesSync: moviesSyncInfo,
      expirySweep,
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
