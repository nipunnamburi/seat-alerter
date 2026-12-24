import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/backend/lib/prisma";
import { isShowExpiredIst } from "@/shared/seat-watch/date";
import { attemptServerSeatFetch } from "@/backend/lib/seat-watch/fetcher";
import { serializeSeatWatch } from "@/backend/lib/seat-watch/serialize";
import { processWatchSnapshot } from "@/backend/lib/seat-watch/service";
import type { Platform } from "@/shared/seat-watch/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const watch = await prisma.seatWatch.findUnique({ where: { id } });
    if (!watch) {
      return NextResponse.json({ error: "Watch not found." }, { status: 404 });
    }

    const now = new Date();
    if (isShowExpiredIst(watch.showDate, watch.showTimeIst, now)) {
      const expired = await prisma.seatWatch.update({
        where: { id: watch.id },
        data: {
          lastCheckedAt: now,
          lastStatus: "EXPIRED",
          isActive: false,
          lastError: "Showtime (IST) has passed.",
        },
        include: {
          snapshots: {
            orderBy: { capturedAt: "desc" },
            take: 1,
            select: { totalSeats: true, availableCount: true, capturedAt: true },
          },
          alertLogs: {
            orderBy: { sentAt: "desc" },
            take: 1,
            select: { seatIds: true, triggerReason: true, sentAt: true },
          },
        },
      });
      return NextResponse.json({
        status: "EXPIRED",
        watch: serializeSeatWatch(expired),
        message: "Showtime (IST) has already passed.",
      });
    }

    const live = await attemptServerSeatFetch({
      sourceUrl: watch.sourceUrl,
      platform: watch.platform as Platform,
    });

    if (live.status === "ERROR_BLOCKED" || !live.seatStates) {
      const blocked = await prisma.seatWatch.update({
        where: { id: watch.id },
        data: {
          lastCheckedAt: now,
          lastStatus: "ERROR_BLOCKED",
          lastError: live.error ?? "Blocked by WAF / client-side seat rendering.",
        },
        include: {
          snapshots: {
            orderBy: { capturedAt: "desc" },
            take: 1,
            select: { totalSeats: true, availableCount: true, capturedAt: true },
          },
          alertLogs: {
            orderBy: { sentAt: "desc" },
            take: 1,
            select: { seatIds: true, triggerReason: true, sentAt: true },
          },
        },
      });

      return NextResponse.json({
        status: "ERROR_BLOCKED",
        error: live.error,
        httpStatus: live.httpStatus,
        watch: serializeSeatWatch(blocked),
      });
    }

    const outcome = await processWatchSnapshot({
      watchId: watch.id,
      seatStates: live.seatStates,
      capturedAt: live.capturedAt || now,
          allowCachedCapture: Boolean(live.capturedAt),
    });

    const updated = await prisma.seatWatch.findUnique({
      where: { id: watch.id },
      include: {
        snapshots: {
          orderBy: { capturedAt: "desc" },
          take: 1,
          select: { totalSeats: true, availableCount: true, capturedAt: true },
        },
        alertLogs: {
          orderBy: { sentAt: "desc" },
          take: 1,
          select: { seatIds: true, triggerReason: true, sentAt: true },
        },
      },
    });

    return NextResponse.json({
      status: outcome.status,
      outcome,
      watch: updated ? serializeSeatWatch(updated) : null,
    });
  } catch (err) {
    console.error("[POST /api/seat-watch/[id]/check]", err);
    return NextResponse.json(
      { error: "Failed to run live seat check." },
      { status: 500 }
    );
  }
}
