import type { SeatAlertLog, SeatSnapshot, SeatWatch } from "@prisma/client";
import type { City, Platform, SeatWatchDTO, WatchStatus } from "@/shared/seat-watch/types";

type WatchWithRelations = SeatWatch & {
  snapshots?: Pick<SeatSnapshot, "totalSeats" | "availableCount" | "capturedAt">[];
  alertLogs?: Pick<SeatAlertLog, "seatIds" | "triggerReason" | "sentAt">[];
};

export function serializeSeatWatch(watch: WatchWithRelations): SeatWatchDTO {
  const latestSnap = watch.snapshots?.[0] ?? null;
  const lastLog = watch.alertLogs?.[0] ?? null;

  return {
    id: watch.id,
    email: watch.email,
    platform: watch.platform as Platform,
    city: watch.city as City,
    sourceUrl: watch.sourceUrl,
    movieTitle: watch.movieTitle,
    language: watch.language,
    venueName: watch.venueName,
    screen: watch.screen,
    showDate: watch.showDate,
    showTimeIst: watch.showTimeIst,
    targetRows: watch.targetRows,
    targetSeats: watch.targetSeats,
    seatRange: watch.seatRange,
    minConsecutive: watch.minConsecutive,
    watchHolds: watch.watchHolds,
    lastCheckedAt: watch.lastCheckedAt ? watch.lastCheckedAt.toISOString() : null,
    lastStatus: watch.lastStatus as WatchStatus,
    lastError: watch.lastError,
    isActive: watch.isActive,
    createdAt: watch.createdAt.toISOString(),
    updatedAt: watch.updatedAt.toISOString(),
    latestSnapshot: latestSnap
      ? {
          totalSeats: latestSnap.totalSeats,
          availableCount: latestSnap.availableCount,
          capturedAt: latestSnap.capturedAt.toISOString(),
        }
      : null,
    lastAlert: lastLog
      ? {
          seatIds: lastLog.seatIds,
          triggerReason: lastLog.triggerReason,
          sentAt: lastLog.sentAt.toISOString(),
        }
      : null,
  };
}
