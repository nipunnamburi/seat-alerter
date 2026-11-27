import type {
  Alert as PrismaAlert,
  AlertStatus as PrismaAlertStatus,
} from "@prisma/client";
import { formatTheatreSelectionSummary } from "@/data/hyderabad-theatres";
import type { AlertStatus, TicketAlert } from "@/types/alert";

export function formatDateISOToLabel(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round(
    (parsed.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );

  const monthDay = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(parsed);

  if (diffDays === 0) return `Today, ${monthDay}`;
  if (diffDays === 1) return `Tomorrow, ${monthDay}`;

  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(
    parsed
  );
  return `${weekday}, ${monthDay}`;
}

export function mapPrismaStatus(status: PrismaAlertStatus): AlertStatus {
  if (status === "TRIGGERED_CLOSED") return "Tickets Opened — Closed";
  if (status === "CANCELLED") return "Cancelled";
  return "Monitoring";
}

export function mapPrismaAlertToDTO(
  alert: PrismaAlert,
  simulatedShowtimes?: string[]
): TicketAlert {
  const theatreIds = alert.theatreIds ?? [];
  const theatreNames = alert.theatreNames ?? [];
  return {
    id: alert.id,
    movieId: alert.movieId,
    movieTitle: alert.movieTitle,
    theatreIds,
    theatreNames,
    theatreName: formatTheatreSelectionSummary(theatreNames),
    dateISO: alert.targetDate,
    dateLabel: formatDateISOToLabel(alert.targetDate),
    email: alert.email,
    status: mapPrismaStatus(alert.status),
    manageToken: alert.manageToken,
    createdAt: alert.createdAt.toISOString(),
    triggeredAt: alert.triggeredAt ? alert.triggeredAt.toISOString() : null,
    simulatedShowtimes,
  };
}
