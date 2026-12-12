import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BmsTicketsOpenedEmail } from "@/emails/BmsTicketsOpenedEmail";
import { formatDateISOToLabel } from "@/lib/alert-mapper";
import { sendSingleEmail } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import type { TicketAlert } from "@/types/alert";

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
    if (!z.string().uuid().safeParse(id).success) {
      return NextResponse.json(
        { error: "Invalid BookMyShow subscription ID" },
        { status: 400 }
      );
    }

    const subscription = await prisma.bmsWatchSubscription.findUnique({
      where: { id },
      include: { theatre: true },
    });

    if (!subscription) {
      return NextResponse.json(
        { error: "BookMyShow alert not found" },
        { status: 404 }
      );
    }

    const showDateISO =
      subscription.targetDate || new Date().toISOString().slice(0, 10);
    const showDateLabel = formatDateISOToLabel(showDateISO);
    const movieTitle = subscription.movieQuery || "Upcoming Feature";
    const showtimes = [
      "07:15 AM",
      "11:00 AM",
      "02:45 PM",
      "06:30 PM",
      "10:15 PM",
    ];
    const bookingUrl =
      subscription.theatre.sourceUrl ||
      "https://in.bookmyshow.com/hyderabad/cinemas";

    const simDedupeKey = crypto
      .createHash("sha256")
      .update(`sim|${subscription.id}|${showDateISO}`)
      .digest("hex");

    const mailResult = await sendSingleEmail({
      to: subscription.email,
      subject: `[BookMyShow] Tickets Just Opened: ${movieTitle} at ${subscription.theatre.name} (${showDateLabel})`,
      react: BmsTicketsOpenedEmail({
        theatreName: subscription.theatre.name,
        areaOrLocality: subscription.theatre.areaOrLocality,
        movieTitle,
        showDateLabel,
        showTimes: showtimes,
        format: "4K Laser • Dolby Atmos",
        bookingUrl,
      }),
    });

    if (mailResult.sent) {
      await prisma.$executeRaw`
        INSERT INTO bms_alert_dispatches (subscription_id, dedupe_key)
        VALUES (${subscription.id}::uuid, ${simDedupeKey})
        ON CONFLICT (dedupe_key) DO NOTHING
      `;
    }

    const dto: TicketAlert = {
      id: subscription.id,
      movieId: movieTitle,
      movieTitle,
      theatreIds: [subscription.bmsTheatreId],
      theatreNames: [subscription.theatre.name],
      theatreName: subscription.theatre.name,
      dateISO: showDateISO,
      dateLabel: showDateLabel,
      email: subscription.email,
      status: "Tickets Opened — Closed",
      districtUrl: bookingUrl,
      createdAt: subscription.createdAt.toISOString(),
      triggeredAt: new Date().toISOString(),
      simulatedShowtimes: showtimes,
    };

    return NextResponse.json({
      alert: dto,
      emailSent: mailResult.sent,
      emailProvider: mailResult.provider,
      emailError: mailResult.error,
    });
  } catch (error) {
    console.error("POST /api/bms/alerts/[id]/simulate error:", error);
    return NextResponse.json(
      { error: "Failed to simulate BookMyShow ticket opening" },
      { status: 500 }
    );
  }
}
