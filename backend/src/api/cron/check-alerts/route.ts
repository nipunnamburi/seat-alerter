import { getSiteSettings } from "@/backend/lib/admin/settings";
import { NextRequest, NextResponse } from "next/server";
import { Receiver } from "@upstash/qstash";
import { extractLanguageFromMovieId } from "@/backend/emails/TicketAlertEmail";
import { TicketsOpenedEmail } from "@/backend/emails/TicketsOpenedEmail";
import { formatDateISOToLabel } from "@/backend/lib/alert-mapper";
import { getCityConfig, parseCityCode, type CityCode } from "@/shared/lib/cities";
import {
  fetchDistrictShowtimes,
  findCachedMovieByTitle,
  findMatchingVenueForAlert,
  syncDistrictMovies,
} from "@/backend/lib/fetcher/district-hyderabad";
import { sendBatchEmails, type EmailMessage } from "@/backend/lib/mailer";
import {
  batchUpdateDistrictTheatreCounts,
  runDistrictMovieExpirySweep,
} from "@/backend/lib/movie-expiry-sweep";
import { prisma } from "@/backend/lib/prisma";
import {
  getAlertSentLockKey,
  getDailyCounterKey,
  getDailyEmailLimit,
  redis,
} from "@/backend/lib/redis";
import { APP_URL } from "@/backend/lib/resend";


async function isAuthorizedCronRequest(
  request: NextRequest,
  rawBody: string
): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return true;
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

async function handleCronCheck(request: NextRequest) {
  const rawBody = request.method === "POST" ? await request.text() : "";
  const authorized = await isAuthorizedCronRequest(request, rawBody);

  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Sync District Hyderabad movie catalog (5-minute window via Redis)
    let moviesSyncInfo: {
      synced: boolean;
      source: string;
      count: number;
      purgedCount: number;
    } = {
      synced: false,
      source: "NONE",
      count: 0,
      purgedCount: 0,
    };
    try {
      const syncResult = await syncDistrictMovies();
      moviesSyncInfo = {
        synced: syncResult.synced,
        source: syncResult.source,
        count: syncResult.count,
        purgedCount: syncResult.purgedCount,
      };
    } catch (syncErr) {
      console.error("syncDistrictMovies failed inside cron:", syncErr);
    }

    const siteSettings = await getSiteSettings();
    const monitoringAlerts = await prisma.alert.findMany({
      where: { status: "MONITORING", city: { in: (["hyderabad", "bengaluru"] as const).filter(city => siteSettings.cities[city].district) } },
      orderBy: { createdAt: "asc" },
    });

    if (monitoringAlerts.length === 0) {
      const expirySweep = await runDistrictMovieExpirySweep(new Date());
      return NextResponse.json({
        checkedPairs: 0,
        matchedAlerts: 0,
        emailsSent: 0,
        moviesSync: moviesSyncInfo,
        expirySweep,
        message: "No active monitoring alerts.",
      });
    }

    // Auto-resolve any custom-* or tmdb-* alerts whose movie just appeared on District
    const hasUnresolvedAlerts = monitoringAlerts.some(
      (a) => a.movieId.startsWith("custom-") || a.movieId.startsWith("tmdb-")
    );
    let resolvedCustomCount = 0;

    if (hasUnresolvedAlerts) {
      const cachedMovies = await prisma.cachedMovie.findMany({
        select: { districtSlug: true, title: true, language: true },
      });

      for (const alert of monitoringAlerts) {
        if (
          !alert.movieId.startsWith("custom-") &&
          !alert.movieId.startsWith("tmdb-")
        ) {
          continue;
        }
        const matched = findCachedMovieByTitle(alert.movieTitle, cachedMovies);
        if (!matched) continue;

        const duplicateTarget = await prisma.alert.findFirst({
          where: {
            id: { not: alert.id },
            city: alert.city,
            email: alert.email,
            movieId: matched.districtSlug,
            theatreKey: alert.theatreKey,
            targetDate: alert.targetDate,
            status: "MONITORING",
          },
        });

        if (!duplicateTarget) {
          await prisma.alert.update({
            where: { id: alert.id },
            data: { movieId: matched.districtSlug },
          });
          alert.movieId = matched.districtSlug;
          resolvedCustomCount += 1;
        }
      }
    }

    // Batch all MONITORING alerts strictly by unique (city, movieSlug, targetDate) pair
    const grouped = new Map<
      string,
      {
        city: CityCode;
        movieId: string;
        targetDate: string;
        alerts: typeof monitoringAlerts;
      }
    >();
    for (const alert of monitoringAlerts) {
      const city = parseCityCode(alert.city);
      const key = `${city}\u0000${alert.movieId}\u0000${alert.targetDate}`;
      let bucket = grouped.get(key);
      if (!bucket) {
        bucket = {
          city,
          movieId: alert.movieId,
          targetDate: alert.targetDate,
          alerts: [],
        };
        grouped.set(key, bucket);
      }
      bucket.alerts.push(alert);
    }

    let checkedPairs = 0;
    let matchedAlertsCount = 0;
    let emailsSent = 0;
    let skippedRateLimit = 0;
    const activeTheatreCountsBySlug = new Map<string, number>();

    for (const {
      city,
      movieId: movieSlug,
      targetDate,
      alerts: alertsForPair,
    } of grouped.values()) {
      checkedPairs += 1;

      const pollResult = await fetchDistrictShowtimes(movieSlug, targetDate, {
        city,
      });
      if (pollResult.source !== "SIMULATED" && pollResult.source !== "NONE") {
        const prevCount = activeTheatreCountsBySlug.get(movieSlug) ?? 0;
        if (pollResult.venues.length > prevCount) {
          activeTheatreCountsBySlug.set(movieSlug, pollResult.venues.length);
        } else if (!activeTheatreCountsBySlug.has(movieSlug)) {
          activeTheatreCountsBySlug.set(movieSlug, pollResult.venues.length);
        }
      }
      if (pollResult.venues.length === 0) {
        continue;
      }

      const emailBatch: {
        alertId: string;
        city: string;
        email: string;
        movieId: string;
        theatreKey: string;
        targetDate: string;
        payload: EmailMessage;
      }[] = [];

      for (const alert of alertsForPair) {
        const matchedVenue = findMatchingVenueForAlert(
          alert.theatreIds,
          pollResult.venues
        );
        if (!matchedVenue) continue;

        matchedAlertsCount += 1;

        // Skip if already locked from a previous send
        if (redis && (await redis.get(getAlertSentLockKey(alert.id)))) {
          continue;
        }

        const cityConfig = getCityConfig(alert.city);
        const language = extractLanguageFromMovieId(alert.movieId);
        const manageUrl = `${APP_URL}/?city=${encodeURIComponent(
          cityConfig.code
        )}&manageEmail=${encodeURIComponent(
          alert.email
        )}&token=${encodeURIComponent(alert.manageToken)}`;

        emailBatch.push({
          alertId: alert.id,
          city: alert.city,
          email: alert.email,
          movieId: alert.movieId,
          theatreKey: alert.theatreKey,
          targetDate: alert.targetDate,
          payload: {
            to: alert.email,
            subject: `🎟️ Tickets Just Opened on District (${cityConfig.label}): ${alert.movieTitle} (${formatDateISOToLabel(alert.targetDate)})!`,
            react: TicketsOpenedEmail({
              city: cityConfig.label,
              movieTitle: alert.movieTitle,
              language,
              theatreName: matchedVenue.theatreName,
              targetDateLabel: formatDateISOToLabel(alert.targetDate),
              showtimes: matchedVenue.showtimes,
              districtUrl: matchedVenue.districtUrl,
              manageUrl,
            }),
          },
        });
      }

      if (emailBatch.length === 0) continue;

      const used = redis ? (await redis.get<number>(getDailyCounterKey())) ?? 0 : 0;
      const capacity = redis ? Math.max(0, getDailyEmailLimit() - used) : emailBatch.length;
      const candidates = emailBatch.slice(0, capacity);
      skippedRateLimit += emailBatch.length - candidates.length;
      if (!candidates.length) continue;

      // A database lease also protects deployments without Redis. Its duration
      // exceeds the worker lifetime so a stopped worker can be retried later.
      const now = new Date();
      const dispatchClaimUntil = new Date(now.getTime() + 120_000);
      const claimed = await prisma.alert.updateManyAndReturn({
        where: {
          id: { in: candidates.map((item) => item.alertId) },
          status: "MONITORING",
          OR: [{ dispatchClaimUntil: null }, { dispatchClaimUntil: { lt: now } }],
        },
        data: { dispatchClaimUntil },
        select: { id: true },
      });
      const claimedIds = new Set(claimed.map((row) => row.id));
      const pending = candidates.filter((item) => claimedIds.has(item.alertId));
      if (!pending.length) continue;
      const batchSend = await sendBatchEmails(pending.map((item) => item.payload));
      const sent = new Set(batchSend.sentIndices);
      const sentItems = pending.filter((_, index) => sent.has(index));
      emailsSent += sentItems.length;
      await prisma.alert.updateMany({
        where: {
          id: { in: pending.filter((_, index) => !sent.has(index)).map((item) => item.alertId) },
          dispatchClaimUntil,
        },
        data: { dispatchClaimUntil: null },
      });
      if (!sentItems.length) continue;

      // Close triggered alerts in PostgreSQL
      for (const item of sentItems) {
        await prisma.alert.deleteMany({
          where: {
            id: { not: item.alertId },
            city: item.city,
            email: item.email,
            movieId: item.movieId,
            theatreKey: item.theatreKey,
            targetDate: item.targetDate,
            status: "TRIGGERED_CLOSED",
          },
        });
      }

      await prisma.alert.updateMany({
        where: {
          id: { in: sentItems.map((b) => b.alertId) },
          status: "MONITORING",
          dispatchClaimUntil,
        },
        data: {
          status: "TRIGGERED_CLOSED",
          triggeredAt: new Date(),
          dispatchClaimUntil: null,
        },
      });
    }

    // Batch-update observed active theatre counts & run isolated archival sweep
    await batchUpdateDistrictTheatreCounts(activeTheatreCountsBySlug).catch(
      (err) => console.error("Failed updating District theatre counts:", err)
    );
    const expirySweep = await runDistrictMovieExpirySweep(new Date());

    const dailyLimit = getDailyEmailLimit();
    const dailySentTotal = redis
      ? (await redis.get<number>(getDailyCounterKey())) ?? 0
      : emailsSent;

    return NextResponse.json({
      checkedPairs,
      matchedAlerts: matchedAlertsCount,
      resolvedCustomAlerts: resolvedCustomCount,
      emailsSent,
      skippedRateLimit,
      moviesSync: moviesSyncInfo,
      expirySweep,
      dailyQuotaUsed: `${dailySentTotal}/${dailyLimit}`,
    });
  } catch (error) {
    console.error("Cron alert check error:", error);
    return NextResponse.json(
      { error: "Cron alert check failed" },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handleCronCheck(request);
}

export async function POST(request: NextRequest) {
  return handleCronCheck(request);
}
