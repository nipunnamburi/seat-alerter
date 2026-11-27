import { NextRequest, NextResponse } from "next/server";
import { Receiver } from "@upstash/qstash";
import { TicketsOpenedEmail } from "@/emails/TicketsOpenedEmail";
import { formatDateISOToLabel } from "@/lib/alert-mapper";
import {
  fetchHyderabadShowtimes,
  findMatchingVenueForAlert,
} from "@/lib/fetcher/hyderabad-shows";
import { syncHyderabadMovies } from "@/lib/fetcher/sync-hyderabad-movies";
import { prisma } from "@/lib/prisma";
import {
  RESEND_DAILY_FREE_LIMIT,
  acquireAlertSentLock,
  canSendDailyEmails,
  getDailyCounterKey,
  incrementDailyEmailCount,
  redis,
} from "@/lib/redis";
import { RESEND_FROM_EMAIL, resend } from "@/lib/resend";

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

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const authorized = await isAuthorizedCronRequest(request, rawBody);

  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Sync Hyderabad movie catalog (throttled to once every 15 minutes via Redis)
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
      const syncResult = await syncHyderabadMovies();
      moviesSyncInfo = {
        synced: syncResult.synced,
        source: syncResult.source,
        count: syncResult.count,
        purgedCount: syncResult.purgedCount,
      };
    } catch (syncErr) {
      console.error("syncHyderabadMovies failed inside cron:", syncErr);
    }

    const monitoringAlerts = await prisma.alert.findMany({
      where: { status: "MONITORING" },
      orderBy: { createdAt: "asc" },
    });

    if (monitoringAlerts.length === 0) {
      return NextResponse.json({
        checkedPairs: 0,
        matchedAlerts: 0,
        emailsSent: 0,
        moviesSync: moviesSyncInfo,
        message: "No active monitoring alerts.",
      });
    }

    // Group active alerts by unique (movieId, targetDate) pair so we only poll once per movie/date
    const grouped = new Map<string, typeof monitoringAlerts>();
    for (const alert of monitoringAlerts) {
      const key = `${alert.movieId}::${alert.targetDate}`;
      const bucket = grouped.get(key) ?? [];
      bucket.push(alert);
      grouped.set(key, bucket);
    }

    let checkedPairs = 0;
    let matchedAlertsCount = 0;
    let emailsSent = 0;
    let skippedRateLimit = 0;

    for (const [pairKey, alertsForPair] of grouped.entries()) {
      const [movieId, targetDate] = pairKey.split("::");
      checkedPairs += 1;

      const pollResult = await fetchHyderabadShowtimes(movieId, targetDate);
      if (pollResult.venues.length === 0) {
        continue;
      }

      const emailBatch: {
        alertId: string;
        email: string;
        movieId: string;
        theatreKey: string;
        targetDate: string;
        payload: {
          from: string;
          to: string;
          subject: string;
          react: React.ReactElement;
        };
      }[] = [];

      for (const alert of alertsForPair) {
        const matchedVenue = findMatchingVenueForAlert(
          alert.theatreIds,
          pollResult.venues
        );
        if (!matchedVenue) continue;

        matchedAlertsCount += 1;

        // Idempotency lock: guarantee Email #2 is never dispatched twice for this alert
        const lockAcquired = await acquireAlertSentLock(alert.id);
        if (!lockAcquired) continue;

        emailBatch.push({
          alertId: alert.id,
          email: alert.email,
          movieId: alert.movieId,
          theatreKey: alert.theatreKey,
          targetDate: alert.targetDate,
          payload: {
            from: RESEND_FROM_EMAIL,
            to: alert.email,
            subject: `🎟️ Tickets Just Opened: ${alert.movieTitle} (${formatDateISOToLabel(alert.targetDate)})!`,
            react: TicketsOpenedEmail({
              movieTitle: alert.movieTitle,
              theatreName: matchedVenue.theatreName,
              targetDateLabel: formatDateISOToLabel(alert.targetDate),
              showtimes: matchedVenue.showtimes,
              bookingUrl: matchedVenue.bookingUrl,
            }),
          },
        });
      }

      if (emailBatch.length === 0) continue;

      const withinDailyQuota = await canSendDailyEmails(emailBatch.length);
      if (!withinDailyQuota) {
        skippedRateLimit += emailBatch.length;
        continue;
      }

      // Send via Resend batch API (up to 100 emails per batch)
      if (resend) {
        for (let i = 0; i < emailBatch.length; i += 100) {
          const chunk = emailBatch.slice(i, i + 100);
          const batchResult = await resend.batch.send(
            chunk.map((item) => item.payload)
          );
          if (!batchResult.error) {
            emailsSent += chunk.length;
            await incrementDailyEmailCount(chunk.length);
          } else {
            console.error("Resend batch send error:", batchResult.error);
          }
        }
      }

      // Close triggered alerts in PostgreSQL
      for (const item of emailBatch) {
        await prisma.alert.deleteMany({
          where: {
            id: { not: item.alertId },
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
          id: { in: emailBatch.map((b) => b.alertId) },
        },
        data: {
          status: "TRIGGERED_CLOSED",
          triggeredAt: new Date(),
        },
      });
    }

    const dailySentTotal = redis
      ? (await redis.get<number>(getDailyCounterKey())) ?? 0
      : emailsSent;

    return NextResponse.json({
      checkedPairs,
      matchedAlerts: matchedAlertsCount,
      emailsSent,
      skippedRateLimit,
      moviesSync: moviesSyncInfo,
      dailyQuotaUsed: `${dailySentTotal}/${RESEND_DAILY_FREE_LIMIT}`,
    });
  } catch (error) {
    console.error("POST /api/cron/check-alerts error:", error);
    return NextResponse.json(
      { error: "Cron alert check failed" },
      { status: 500 }
    );
  }
}
