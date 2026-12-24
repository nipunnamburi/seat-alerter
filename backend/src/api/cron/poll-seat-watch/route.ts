import { Receiver } from "@upstash/qstash";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/backend/lib/prisma";
import { isShowExpiredIst } from "@/shared/seat-watch/date";
import { attemptServerSeatFetch } from "@/backend/lib/seat-watch/fetcher";
import { withPollingLock } from "@/backend/lib/seat-watch/lock";
import { processWatchSnapshot } from "@/backend/lib/seat-watch/service";
import type { Platform } from "@/shared/seat-watch/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function verifyCronAuth(req: NextRequest, rawBody: string): Promise<boolean> {
  // 1. Bearer CRON_SECRET
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization")?.trim();
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return true;
  }

  // 2. Upstash QStash signature verification
  const signature = req.headers.get("upstash-signature");
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY?.trim();
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY?.trim();
  if (signature && currentSigningKey && nextSigningKey) {
    try {
      const receiver = new Receiver({ currentSigningKey, nextSigningKey });
      return await receiver.verify({
        signature,
        body: rawBody,
        url: req.url,
      });
    } catch {
      return false;
    }
  }

  // Allow unauthenticated calls only when CRON_SECRET is unset in dev
  return !cronSecret && process.env.NODE_ENV !== "production";
}

async function runPoll(req: NextRequest) {
  const rawBody = req.method === "POST" ? await req.text() : "";
  const authorized = await verifyCronAuth(req, rawBody);
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized cron invocation." }, { status: 401 });
  }

  const lockOutcome = await withPollingLock("seat-watch:cron-poll", 120, async () => {
    const activeWatches = await prisma.seatWatch.findMany({
      where: { isActive: true },
      orderBy: [{ lastCheckedAt: "asc" }, { createdAt: "asc" }],
      take: 50,
    });

    const summary: {
      total: number;
      checked: number;
      matched: number;
      blocked: number;
      expired: number;
      errors: number;
      results: Array<{ id: string; status: string; error?: string }>;
    } = {
      total: activeWatches.length,
      checked: 0,
      matched: 0,
      blocked: 0,
      expired: 0,
      errors: 0,
      results: [],
    };

    for (const watch of activeWatches) {
      const now = new Date();
      try {
        if (isShowExpiredIst(watch.showDate, watch.showTimeIst, now)) {
          await prisma.seatWatch.update({
            where: { id: watch.id },
            data: {
              lastCheckedAt: now,
              lastStatus: "EXPIRED",
              isActive: false,
              lastError: "Showtime (IST) has passed.",
            },
          });
          summary.expired++;
          summary.results.push({ id: watch.id, status: "EXPIRED" });
          continue;
        }

        const live = await attemptServerSeatFetch({
          sourceUrl: watch.sourceUrl,
          platform: watch.platform as Platform,
        });
        summary.checked++;

        if (live.status === "ERROR_BLOCKED" || !live.seatStates) {
          await prisma.seatWatch.update({
            where: { id: watch.id },
            data: {
              lastCheckedAt: now,
              lastStatus: "ERROR_BLOCKED",
              lastError: live.error ?? "Blocked by WAF / client-side rendering.",
            },
          });
          summary.blocked++;
          summary.results.push({
            id: watch.id,
            status: "ERROR_BLOCKED",
            error: live.error,
          });
          continue;
        }

        const processed = await processWatchSnapshot({
          watchId: watch.id,
          seatStates: live.seatStates,
          capturedAt: live.capturedAt || now,
          allowCachedCapture: Boolean(live.capturedAt),
        });
        if (processed.alertSent) {
          summary.matched++;
        }
        summary.results.push({ id: watch.id, status: processed.status });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unknown watch error";
        summary.errors++;
        summary.results.push({ id: watch.id, status: "ERROR", error: msg });
        try {
          await prisma.seatWatch.update({
            where: { id: watch.id },
            data: {
              lastCheckedAt: now,
              lastStatus: "ERROR_BLOCKED",
              lastError: msg,
            },
          });
        } catch {
          // Swallow nested update error so sibling watches continue cleanly
        }
      }
    }

    return summary;
  });

  if (!lockOutcome.acquired) {
    return NextResponse.json(
      { skipped: true, reason: "Another poll cycle currently holds the lock." },
      { status: 409 }
    );
  }

  return NextResponse.json({
    ok: true,
    ...lockOutcome.result,
  });
}

export async function GET(req: NextRequest) {
  return runPoll(req);
}

export async function POST(req: NextRequest) {
  return runPoll(req);
}
