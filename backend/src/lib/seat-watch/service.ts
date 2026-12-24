import type { Prisma } from "@prisma/client";
import { prisma } from "@/backend/lib/prisma";
import {
  MAX_SNAPSHOTS_PER_WATCH,
  computeSeatDiff,
  countSeatStates,
  shouldSendAlert,
} from "@/shared/seat-watch/diff";
import { sendSeatOpenedAlertEmail, type EmailSendResult } from "./email";
import { formatShowDateLabel } from "@/shared/seat-watch/date";
import { buildShowDeepLink } from "@/shared/seat-watch/parser";
import type {
  AvailableHistoryMap,
  City,
  Platform,
  SeatCluster,
  SeatStatesMap,
} from "@/shared/seat-watch/types";

/**
 * Retain only the latest 20 snapshots for a given watch.
 */
export async function pruneOldSnapshots(watchId: string): Promise<void> {
  const keep = await prisma.seatSnapshot.findMany({
    where: { watchId },
    orderBy: { capturedAt: "desc" },
    skip: MAX_SNAPSHOTS_PER_WATCH,
    select: { id: true },
  });
  if (keep.length > 0) {
    await prisma.seatSnapshot.deleteMany({
      where: { id: { in: keep.map((k) => k.id) } },
    });
  }
}

export interface ProcessSnapshotOutcome {
  snapshotId: string;
  matchedSeats: string[];
  clusters: SeatCluster[];
  triggerReason: "NEWLY_UNBLOCKED_ROW" | "HOLD_RELEASED" | "MIXED" | null;
  alertSent: boolean;
  alertReason: string;
  emailResult: EmailSendResult | null;
  status: string;
}

/**
 * Persist a new seat snapshot for a watch, compute the diff against the previous
 * snapshot, enforce 15-min cooldown / 60s hold-release race guard, send email alert
 * if matched, and prune snapshots to the latest 20.
 */
export async function processWatchSnapshot(params: {
  watchId: string;
  seatStates: SeatStatesMap;
  capturedAt?: Date;
  forceBaselineHistory?: AvailableHistoryMap;
  isSimulation?: boolean;
  bypassCooldown?: boolean;
  allowCachedCapture?: boolean;
}): Promise<ProcessSnapshotOutcome> {
  const {
    watchId,
    seatStates,
    capturedAt = new Date(),
    isSimulation = false,
    bypassCooldown = false,
  } = params;

  const watch = await prisma.seatWatch.findUnique({
    where: { id: watchId },
    include: {
      snapshots: {
        orderBy: { capturedAt: "desc" },
        take: 1,
      },
      alertLogs: {
        orderBy: { sentAt: "desc" },
        take: 20,
      },
    },
  });

  if (!watch) {
    throw new Error(`SeatWatch ${watchId} not found`);
  }

  if (!watch.isActive) throw new Error("Watch is paused; no snapshot was processed.");
  const prevSnapshot = watch.snapshots[0] ?? null;
  if (prevSnapshot && capturedAt <= prevSnapshot.capturedAt) {
    if (params.allowCachedCapture) return { snapshotId: prevSnapshot.id, matchedSeats: [], clusters: [], triggerReason:null, alertSent:false, alertReason:"No newer published snapshot yet.", emailResult:null, status:watch.lastStatus };
    throw new Error("Snapshot is older than the latest capture.");
  }
  const previousStates = prevSnapshot
    ? (prevSnapshot.seatStates as unknown as SeatStatesMap)
    : null;
  const previousHistory = params.forceBaselineHistory
    ? params.forceBaselineHistory
    : prevSnapshot?.availableHistory
      ? (prevSnapshot.availableHistory as unknown as AvailableHistoryMap)
      : null;

  const diff = computeSeatDiff({
    previousStates,
    previousHistory,
    currentStates: seatStates,
    filters: {
      targetRows: watch.targetRows,
      targetSeats: watch.targetSeats,
      seatRange: watch.seatRange,
      minConsecutive: watch.minConsecutive,
      watchHolds: watch.watchHolds,
    },
    now: capturedAt,
  });

  const { totalSeats, availableCount } = countSeatStates(seatStates);

  const createdSnap = await prisma.seatSnapshot.create({
    data: {
      watchId,
      seatStates: seatStates as unknown as Prisma.InputJsonValue,
      availableHistory: diff.updatedHistory as unknown as Prisma.InputJsonValue,
      totalSeats,
      availableCount,
      capturedAt,
    },
  });

  await pruneOldSnapshots(watchId);

  let alertSent = false;
  let alertReason = "No new matching seat openings in this snapshot.";
  let emailResult: EmailSendResult | null = null;
  let nextStatus = watch.isActive ? "WATCHING" : "PAUSED";

  if (diff.triggerReason && diff.allMatchedSeats.length > 0) {
    const decision = bypassCooldown
      ? {
          send: true,
          reason: "Simulation test alert bypasses cooldown.",
          dedupeKey: `${watch.id}:${diff.triggerReason}:${[...diff.allMatchedSeats].sort().join(",")}:sim:${Date.now()}`,
          cooldownUntil: new Date(capturedAt.getTime() + 15 * 60 * 1000),
        }
      : shouldSendAlert({
          recentLogs: watch.alertLogs,
          watchId: watch.id,
          matchedSeats: diff.allMatchedSeats,
          triggerReason: diff.triggerReason,
          hasGenuineHoldRelease: diff.holdReleasedSeats.length > 0,
          now: capturedAt,
        });

    alertReason = decision.reason;

    if (decision.send) {
      const appUrl =
        process.env.FRONTEND_URL || process.env.NEXT_APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
      const seatLayoutUrl = buildShowDeepLink({
        sourceUrl: watch.sourceUrl,
        platform: watch.platform as Platform,
        showDate: watch.showDate,
        seatIds: diff.allMatchedSeats,
      });

      emailResult = await sendSeatOpenedAlertEmail(watch.email, {
        movieTitle: watch.movieTitle,
        language: watch.language,
        venueName: watch.venueName,
        screen: watch.screen,
        showDate: formatShowDateLabel(watch.showDate),
        showTimeIst: watch.showTimeIst,
        city: watch.city as City,
        platform: watch.platform as Platform,
        clusters: diff.clusters,
        seatLayoutUrl,
        manageUrl: `${appUrl.replace(/\/+$/, "")}/seat-watch?email=${encodeURIComponent(watch.email)}`,
        isSimulation,
      });

      await prisma.seatAlertLog.create({
        data: {
          watchId: watch.id,
          seatIds: diff.allMatchedSeats,
          triggerReason: diff.triggerReason,
          dedupeKey: decision.dedupeKey,
          sentAt: capturedAt,
          cooldownUntil: decision.cooldownUntil,
        },
      });

      alertSent = emailResult.sent;
      nextStatus = "SEAT_MATCHED";
    }
  }

  await prisma.seatWatch.update({
    where: { id: watch.id },
    data: {
      lastCheckedAt: capturedAt,
      lastStatus: nextStatus,
      lastError: null,
    },
  });

  return {
    snapshotId: createdSnap.id,
    matchedSeats: diff.allMatchedSeats,
    clusters: diff.clusters,
    triggerReason: diff.triggerReason,
    alertSent,
    alertReason,
    emailResult,
    status: nextStatus,
  };
}
