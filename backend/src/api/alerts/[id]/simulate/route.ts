import { NextRequest, NextResponse } from "next/server";
import { extractLanguageFromMovieId } from "@/backend/emails/TicketAlertEmail";
import { TicketsOpenedEmail } from "@/backend/emails/TicketsOpenedEmail";
import { formatDateISOToLabel, mapPrismaAlertToDTO } from "@/backend/lib/alert-mapper";
import { getCityConfig } from "@/shared/lib/cities";
import {
  fetchDistrictShowtimes,
  findMatchingVenueForAlert,
} from "@/backend/lib/fetcher/district-hyderabad";
import { sendSingleEmail } from "@/backend/lib/mailer";
import { prisma } from "@/backend/lib/prisma";
import { acquireAlertSentLock } from "@/backend/lib/redis";
import { APP_URL } from "@/backend/lib/resend";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Simulation endpoint is disabled in production" },
      { status: 403 }
    );
  }

  try {
    const { id } = await context.params;
    const alert = await prisma.alert.findUnique({ where: { id } });

    if (!alert) {
      return NextResponse.json({ error: "Alert not found" }, { status: 404 });
    }

    const cityConfig = getCityConfig(alert.city);
    const language = extractLanguageFromMovieId(alert.movieId);
    const pollResult = await fetchDistrictShowtimes(
      alert.movieId,
      alert.targetDate,
      {
        city: cityConfig.code,
        forceSimulate: true,
        preferredTheatreIds: alert.theatreIds,
      }
    );

    const matchedVenue =
      findMatchingVenueForAlert(alert.theatreIds, pollResult.venues) ||
      pollResult.venues[0];

    const showtimes = matchedVenue?.showtimes ?? [
      { time: "07:15 AM", format: "DOLBY ATMOS", availableSeats: 42 },
      { time: "11:00 AM", format: "DOLBY ATMOS", availableSeats: 118 },
      { time: "02:45 PM", format: "4DX", availableSeats: 86 },
      { time: "06:30 PM", format: "DOLBY ATMOS", availableSeats: 24 },
    ];

    const districtUrl =
      matchedVenue?.districtUrl ||
      `https://www.district.in/movies?city=${encodeURIComponent(cityConfig.districtCitySlug)}`;
    const manageUrl = `${APP_URL}/?city=${encodeURIComponent(
      cityConfig.code
    )}&manageEmail=${encodeURIComponent(
      alert.email
    )}&token=${encodeURIComponent(alert.manageToken)}`;

    let emailSent = false;
    const lockAcquired = await acquireAlertSentLock(alert.id);
    if (lockAcquired) {
      const mailResult = await sendSingleEmail({
        to: alert.email,
        subject: `🎟️ Tickets Just Opened on District (${cityConfig.label}): ${alert.movieTitle} (${formatDateISOToLabel(alert.targetDate)})!`,
        react: TicketsOpenedEmail({
          city: cityConfig.label,
          movieTitle: alert.movieTitle,
          language,
          theatreName:
            matchedVenue?.theatreName ||
            alert.theatreNames[0] ||
            `${cityConfig.label} Theatres`,
          targetDateLabel: formatDateISOToLabel(alert.targetDate),
          showtimes,
          districtUrl,
          manageUrl,
        }),
      });
      emailSent = mailResult.sent;
    }

    await prisma.alert.deleteMany({
      where: {
        id: { not: alert.id },
        email: alert.email,
        movieId: alert.movieId,
        theatreKey: alert.theatreKey,
        targetDate: alert.targetDate,
        status: "TRIGGERED_CLOSED",
      },
    });

    const updated = await prisma.alert.update({
      where: { id: alert.id },
      data: {
        status: "TRIGGERED_CLOSED",
        triggeredAt: new Date(),
      },
    });

    const dto = mapPrismaAlertToDTO(
      updated,
      showtimes.map((s) => (s.format ? `${s.time} (${s.format})` : s.time))
    );
    dto.districtUrl = districtUrl;

    return NextResponse.json({
      alert: dto,
      emailSent,
    });
  } catch (error) {
    console.error("POST /api/alerts/[id]/simulate error:", error);
    return NextResponse.json(
      { error: "Failed to simulate ticket opening" },
      { status: 500 }
    );
  }
}
