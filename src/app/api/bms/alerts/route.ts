import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { formatTheatreSelectionSummary } from "@/data/district-theatres";
import { BmsAlertConfirmedEmail } from "@/emails/BmsAlertConfirmedEmail";
import { formatDateISOToLabel } from "@/lib/alert-mapper";
import { mapBmsAlertToDTO } from "@/lib/bms-alert-mapper";
import { sendSingleEmail } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import {
  findBmsCachedMovieByTitle,
  invalidateBmsMoviesCache,
} from "@/lib/providers/bookmyshow/movies";
import { APP_URL } from "@/lib/resend";

const createBmsAlertSchema = z.object({
  movieId: z.string().min(1, "Movie ID is required"),
  movieTitle: z.string().min(1, "Movie title is required"),
  theatreIds: z
    .array(z.string().min(1))
    .min(1, "Select at least one theatre"),
  theatreNames: z
    .array(z.string().min(1))
    .min(1, "Theatre name is required"),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "targetDate must be YYYY-MM-DD"),
  email: z.string().trim().toLowerCase().email("Valid email is required"),
});

const emailQuerySchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email is required"),
});

export async function GET(request: NextRequest) {
  try {
    const emailParam = request.nextUrl.searchParams.get("email") ?? "";
    const parsed = emailQuerySchema.safeParse({ email: emailParam });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid email parameter" },
        { status: 400 }
      );
    }

    const alerts = await prisma.bmsAlert.findMany({
      where: {
        email: parsed.data.email,
        status: { in: ["MONITORING", "TRIGGERED_CLOSED"] },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      alerts: alerts.map((a) => mapBmsAlertToDTO(a)),
    });
  } catch (error) {
    console.error("GET /api/bms/alerts error:", error);
    return NextResponse.json(
      { error: "Failed to fetch BookMyShow alerts" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createBmsAlertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request body" },
        { status: 400 }
      );
    }

    const { movieId, movieTitle, theatreIds, theatreNames, targetDate, email } =
      parsed.data;

    let resolvedMovieId = movieId;
    if (movieId.startsWith("custom-") || movieId.startsWith("tmdb-")) {
      const cachedMovies = await prisma.bmsCachedMovie.findMany({
        select: { bmsSlug: true, title: true, language: true },
      });
      const matched = findBmsCachedMovieByTitle(movieTitle, cachedMovies);
      if (matched) {
        resolvedMovieId = matched.bmsSlug;
      }
    }

    const sortedTheatreIds = Array.from(new Set(theatreIds)).sort();
    const theatreKey = sortedTheatreIds.join(",");
    const theatreSummary = formatTheatreSelectionSummary(theatreNames);

    const existing = await prisma.bmsAlert.findFirst({
      where: {
        email,
        movieId: resolvedMovieId,
        theatreKey,
        targetDate,
        status: "MONITORING",
      },
    });

    if (existing) {
      return NextResponse.json(
        {
          alert: mapBmsAlertToDTO(existing),
          duplicate: true,
          emailSent: false,
          message: "An active alert already exists for this selection.",
        },
        { status: 200 }
      );
    }

    const created = await prisma.bmsAlert.create({
      data: {
        email,
        movieId: resolvedMovieId,
        movieTitle,
        theatreIds: sortedTheatreIds,
        theatreNames,
        theatreKey,
        targetDate,
        status: "MONITORING",
      },
    });

    await prisma.bmsCachedMovie.updateMany({
      where: { bmsSlug: resolvedMovieId },
      data: { activeAlertCount: { increment: 1 } },
    });
    await invalidateBmsMoviesCache();

    const targetDateLabel = formatDateISOToLabel(targetDate);
    const manageUrl = `${APP_URL}/bookmyshow-theatres?manageEmail=${encodeURIComponent(
      email
    )}&token=${encodeURIComponent(created.manageToken)}`;

    const mailResult = await sendSingleEmail({
      to: email,
      subject: `[BookMyShow] Alert Active: ${movieTitle} at ${theatreSummary}`,
      react: BmsAlertConfirmedEmail({
        movieTitle,
        theatreName: theatreNames.join(", "),
        targetDateLabel,
        email,
        manageUrl,
      }),
    });

    return NextResponse.json(
      {
        alert: mapBmsAlertToDTO(created),
        duplicate: false,
        emailSent: mailResult.sent,
        emailProvider: mailResult.provider,
        emailError: mailResult.error,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/bms/alerts error:", error);
    return NextResponse.json(
      { error: "Failed to create BookMyShow alert" },
      { status: 500 }
    );
  }
}
