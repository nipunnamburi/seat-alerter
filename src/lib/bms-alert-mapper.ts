import type {
  BmsAlert as PrismaBmsAlert,
  BmsAlertStatus as PrismaBmsAlertStatus,
} from "@prisma/client";
import { formatTheatreSelectionSummary } from "@/data/district-theatres";
import {
  formatDateISOToLabel,
  type AlertMovieMeta,
} from "@/lib/alert-mapper";
import { parseCityCode } from "@/lib/cities";
import type { AlertStatus, TicketAlert } from "@/types/alert";

export function mapBmsPrismaStatus(status: PrismaBmsAlertStatus): AlertStatus {
  if (status === "TRIGGERED_CLOSED") return "Tickets Opened — Closed";
  if (status === "CANCELLED") return "Cancelled";
  return "Monitoring";
}

export function mapBmsAlertToDTO(
  alert: PrismaBmsAlert,
  simulatedShowtimes?: string[],
  movieMeta?: AlertMovieMeta
): TicketAlert {
  const theatreIds = alert.theatreIds ?? [];
  const theatreNames = alert.theatreNames ?? [];
  return {
    id: alert.id,
    city: parseCityCode(alert.city),
    movieId: alert.movieId,
    movieTitle: alert.movieTitle,
    theatreIds,
    theatreNames,
    theatreName: formatTheatreSelectionSummary(theatreNames),
    dateISO: alert.targetDate,
    dateLabel: formatDateISOToLabel(alert.targetDate),
    email: alert.email,
    status: mapBmsPrismaStatus(alert.status),
    movieStatus: movieMeta?.movieStatus ?? "ACTIVE",
    archiveReason: movieMeta?.archiveReason ?? null,
    manageToken: alert.manageToken,
    districtUrl: "https://in.bookmyshow.com/explore/movies-hyderabad",
    createdAt: alert.createdAt.toISOString(),
    triggeredAt: alert.triggeredAt ? alert.triggeredAt.toISOString() : null,
    simulatedShowtimes,
  };
}
