import { NextRequest, NextResponse } from "next/server";
import { TicketsOpenedEmail } from "@/emails/TicketsOpenedEmail";
import { formatDateISOToLabel, mapPrismaAlertToDTO } from "@/lib/alert-mapper";
import {
  DISTRICT_HYDERABAD_HOME_URL,
  fetchDistrictShowtimes,
  findMatchingVenueForAlert,
} from "@/lib/fetcher/district-hyderabad";
import { prisma } from "@/lib/prisma";
import {
  acquireAlertSentLock,
  canSendDailyEmails,
  incrementDailyEmailCount,
} from "@/lib/redis";
import { RESEND_FROM_EMAIL, resend } from "@/lib/resend";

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

    const pollResult = await fetchDistrictShowtimes(
      alert.movieId,
      alert.targetDate,
      { forceSimulate: true, preferredTheatreIds: alert.theatreIds }
    );

    const matchedVenue =
      findMatchingVenueForAlert(alert.theatreIds, pollResult.venues) ||
      pollResult.venues[0];

    const showtimes = matchedVenue?.showtimes ?? [
      { time: "07:15 AM", format: "DOLBY ATMOS" },
      { time: "11:00 AM", format: "DOLBY ATMOS" },
      { time: "02:45 PM", format: "4DX" },
      { time: "06:30 PM", format: "DOLBY ATMOS" },
    ];

    const districtUrl =
      matchedVenue?.districtUrl || DISTRICT_HYDERABAD_HOME_URL;

    let emailSent = false;
    const lockAcquired = await acquireAlertSentLock(alert.id);
    if (lockAcquired && resend && (await canSendDailyEmails(1))) {
      try {
        const result = await resend.emails.send({
          from: RESEND_FROM_EMAIL,
          to: alert.email,
          subject: `🎟️ Tickets Just Opened on District: ${alert.movieTitle} (${formatDateISOToLabel(alert.targetDate)})!`,
          react: TicketsOpenedEmail({
            movieTitle: alert.movieTitle,
            theatreName:
              matchedVenue?.theatreName ||
              alert.theatreNames[0] ||
              "Hyderabad Theatres",
            targetDateLabel: formatDateISOToLabel(alert.targetDate),
            showtimes,
            districtUrl,
          }),
        });
        if (!result.error) {
          emailSent = true;
          await incrementDailyEmailCount(1);
        }
      } catch (mailError) {
        console.error("Simulation Resend error:", mailError);
      }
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
