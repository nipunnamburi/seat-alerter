import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { BmsTicketsOpenedEmail } from "@/emails/BmsTicketsOpenedEmail";
import { formatDateISOToLabel } from "@/lib/alert-mapper";
import { mapBmsAlertToDTO } from "@/lib/bms-alert-mapper";
import { sendSingleEmail } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";

const BMS_EXPLORE_MOVIES_URL =
  "https://in.bookmyshow.com/explore/movies-hyderabad";

async function acquireBmsAlertSentLock(alertId: string): Promise<boolean> {
  if (!redis) return true;
  const result = await redis.set(`bms_alert_sent:${alertId}`, "1", {
    nx: true,
    ex: 259200,
  });
  return result === "OK";
}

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
    const alert = await prisma.bmsAlert.findUnique({ where: { id } });

    if (!alert) {
      return NextResponse.json({ error: "Alert not found" }, { status: 404 });
    }

    const showtimes = [
      "07:15 AM",
      "11:00 AM",
      "02:45 PM",
      "06:30 PM",
      "10:15 PM",
    ];
    const targetDateLabel = formatDateISOToLabel(alert.targetDate);
    const theatreName = alert.theatreNames[0] || "Hyderabad Theatres";

    let emailSent = false;
    let emailProvider: string | undefined;
    let emailError: string | undefined;

    const lockAcquired = await acquireBmsAlertSentLock(alert.id);
    if (lockAcquired) {
      const mailResult = await sendSingleEmail({
        to: alert.email,
        subject: `[BookMyShow] Tickets Just Opened: ${alert.movieTitle} (${targetDateLabel})!`,
        react: BmsTicketsOpenedEmail({
          theatreName,
          movieTitle: alert.movieTitle,
          showDateLabel: targetDateLabel,
          showTimes: showtimes,
          format: "4K Laser • Dolby Atmos",
          bookingUrl: BMS_EXPLORE_MOVIES_URL,
        }),
      });
      emailSent = mailResult.sent;
      emailProvider = mailResult.provider;
      emailError = mailResult.error;

      if (mailResult.sent) {
        const simDedupeKey = crypto
          .createHash("sha256")
          .update(`sim|${alert.id}|${alert.targetDate}`)
          .digest("hex");
        await prisma.$executeRaw`
          INSERT INTO bms_alert_dispatches (bms_alert_id, dedupe_key)
          VALUES (${alert.id}, ${simDedupeKey})
          ON CONFLICT (dedupe_key) DO NOTHING
        `;
      }
    }

    await prisma.bmsAlert.deleteMany({
      where: {
        id: { not: alert.id },
        email: alert.email,
        movieId: alert.movieId,
        theatreKey: alert.theatreKey,
        targetDate: alert.targetDate,
        status: "TRIGGERED_CLOSED",
      },
    });

    const updated = await prisma.bmsAlert.update({
      where: { id: alert.id },
      data: {
        status: "TRIGGERED_CLOSED",
        triggeredAt: new Date(),
      },
    });

    const dto = mapBmsAlertToDTO(updated, showtimes);
    dto.districtUrl = BMS_EXPLORE_MOVIES_URL;

    return NextResponse.json({
      alert: dto,
      emailSent,
      emailProvider,
      emailError,
    });
  } catch (error) {
    console.error("POST /api/bms/alerts/[id]/simulate error:", error);
    return NextResponse.json(
      { error: "Failed to simulate BookMyShow ticket opening" },
      { status: 500 }
    );
  }
}
