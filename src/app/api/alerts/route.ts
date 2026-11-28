import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { formatTheatreSelectionSummary } from "@/data/district-theatres";
import { AlertConfirmedEmail } from "@/emails/AlertConfirmedEmail";
import { formatDateISOToLabel, mapPrismaAlertToDTO } from "@/lib/alert-mapper";
import {
  findCachedMovieByTitle,
  invalidateDistrictMoviesCache,
} from "@/lib/fetcher/district-hyderabad";
import { prisma } from "@/lib/prisma";
import { canSendDailyEmails, incrementDailyEmailCount } from "@/lib/redis";
import { APP_URL, RESEND_FROM_EMAIL, resend } from "@/lib/resend";

const createAlertSchema = z.object({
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

    const alerts = await prisma.alert.findMany({
      where: {
        email: parsed.data.email,
        status: { in: ["MONITORING", "TRIGGERED_CLOSED"] },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      alerts: alerts.map((a) => mapPrismaAlertToDTO(a)),
    });
  } catch (error) {
    console.error("GET /api/alerts error:", error);
    return NextResponse.json(
      { error: "Failed to fetch alerts" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createAlertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request body" },
        { status: 400 }
      );
    }

    const { movieId, movieTitle, theatreIds, theatreNames, targetDate, email } =
      parsed.data;

    // If user entered a custom movie or TMDB ID, resolve immediately if District already lists it
    let resolvedMovieId = movieId;
    if (movieId.startsWith("custom-") || movieId.startsWith("tmdb-")) {
      const cachedMovies = await prisma.cachedMovie.findMany({
        select: { districtSlug: true, title: true },
      });
      const matched = findCachedMovieByTitle(movieTitle, cachedMovies);
      if (matched) {
        resolvedMovieId = matched.districtSlug;
      }
    }

    const sortedTheatreIds = Array.from(new Set(theatreIds)).sort();
    const theatreKey = sortedTheatreIds.join(",");
    const theatreSummary = formatTheatreSelectionSummary(theatreNames);

    const existing = await prisma.alert.findFirst({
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
          alert: mapPrismaAlertToDTO(existing),
          duplicate: true,
          emailSent: false,
          message: "An active alert already exists for this selection.",
        },
        { status: 200 }
      );
    }

    const created = await prisma.alert.create({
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

    await prisma.cachedMovie.updateMany({
      where: { districtSlug: resolvedMovieId },
      data: { activeAlertCount: { increment: 1 } },
    });
    await invalidateDistrictMoviesCache();

    let emailSent = false;
    if (resend && (await canSendDailyEmails(1))) {
      try {
        const targetDateLabel = formatDateISOToLabel(targetDate);
        const manageUrl = `${APP_URL}/?manageEmail=${encodeURIComponent(
          email
        )}&token=${encodeURIComponent(created.manageToken)}`;

        const sendResult = await resend.emails.send({
          from: RESEND_FROM_EMAIL,
          to: email,
          subject: `Alert Active: ${movieTitle} at ${theatreSummary}`,
          react: AlertConfirmedEmail({
            movieTitle,
            theatreName: theatreNames.join(", "),
            targetDateLabel,
            email,
            manageUrl,
          }),
        });

        if (!sendResult.error) {
          emailSent = true;
          await incrementDailyEmailCount(1);
        } else {
          console.error("Resend confirmation error:", sendResult.error);
        }
      } catch (mailError) {
        console.error("Resend send failed:", mailError);
      }
    }

    return NextResponse.json(
      {
        alert: mapPrismaAlertToDTO(created),
        duplicate: false,
        emailSent,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/alerts error:", error);
    return NextResponse.json(
      { error: "Failed to create alert" },
      { status: 500 }
    );
  }
}
