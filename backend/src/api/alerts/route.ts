import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ANY_THEATRE_ID,
  DISTRICT_THEATRES,
  formatTheatreSelectionSummary,
} from "@/shared/data/district-theatres";
import { BENGALURU_DISTRICT_THEATRES } from "@/shared/data/bengaluru-theatres";
import { AlertConfirmedEmail } from "@/backend/emails/AlertConfirmedEmail";
import {
  formatDateISOToLabel,
  mapPrismaAlertToDTO,
  type AlertMovieMeta,
} from "@/backend/lib/alert-mapper";
import { parseCityCode, type CityCode } from "@/shared/lib/cities";
import {
  findCachedMovieByTitle,
  invalidateDistrictMoviesCache,
} from "@/backend/lib/fetcher/district-hyderabad";
import { sendSingleEmail } from "@/backend/lib/mailer";
import { classifyMovieWindow } from "@/shared/lib/movie-window";
import { prisma } from "@/backend/lib/prisma";
import { APP_URL } from "@/backend/lib/resend";

const createAlertSchema = z.object({
  city: z.enum(["hyderabad", "bengaluru"]).optional().default("hyderabad"),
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

async function validateTheatreIdsForCity(
  city: CityCode,
  theatreIds: string[]
): Promise<{ valid: boolean; invalidIds: string[] }> {
  const specificIds = theatreIds.filter((id) => id !== ANY_THEATRE_ID);
  if (specificIds.length === 0) {
    return { valid: true, invalidIds: [] };
  }

  const cityDbTheatres = await prisma.theatre.findMany({
    where: { city },
    select: { slug: true },
  });

  const allowedSet =
    cityDbTheatres.length > 0
      ? new Set(cityDbTheatres.map((t) => t.slug))
      : new Set(
          (city === "bengaluru"
            ? BENGALURU_DISTRICT_THEATRES
            : DISTRICT_THEATRES
          ).map((t) => t.id)
        );

  const invalidIds = specificIds.filter((id) => !allowedSet.has(id));
  return { valid: invalidIds.length === 0, invalidIds };
}

const emailQuerySchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email is required"),
});

export async function GET(request: NextRequest) {
  try {
    const emailParam = request.nextUrl.searchParams.get("email") ?? "";
    const cityParam = request.nextUrl.searchParams.get("city");
    const parsed = emailQuerySchema.safeParse({ email: emailParam });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid email parameter" },
        { status: 400 }
      );
    }

    const manageToken = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!manageToken) {
      return NextResponse.json({ error: "Open the management link in your confirmation email." }, { status: 401 });
    }

    const filterByCity =
      cityParam && cityParam.toLowerCase() !== "all"
        ? parseCityCode(cityParam)
        : undefined;

    const alerts = await prisma.alert.findMany({
      where: {
        email: parsed.data.email,
        manageToken,
        status: { in: ["MONITORING", "TRIGGERED_CLOSED"] },
        ...(filterByCity ? { city: filterByCity } : {}),
      },
      orderBy: { createdAt: "desc" },
    });

    const movieIds = Array.from(new Set(alerts.map((a) => a.movieId)));
    const movieMetaBySlug = new Map<string, AlertMovieMeta>();
    if (movieIds.length > 0) {
      const now = new Date();
      const movieRows = await prisma.cachedMovie.findMany({
        where: { districtSlug: { in: movieIds } },
        select: {
          districtSlug: true,
          releaseDate: true,
          firstSeenAt: true,
          expiresAt: true,
          archivedAt: true,
          archiveReason: true,
          activeTheatreCount: true,
          keepActiveOverride: true,
        },
      });
      for (const movie of movieRows) {
        const window = classifyMovieWindow(movie, now);
        const isArchived = window.bucket === "EXPIRED";
        movieMetaBySlug.set(movie.districtSlug, {
          movieStatus: isArchived ? "ARCHIVED" : "ACTIVE",
          archiveReason: isArchived
            ? movie.archiveReason || "THIRD_WEEKEND_EXPIRED"
            : null,
        });
      }
    }

    return NextResponse.json({
      alerts: alerts.map((a) =>
        mapPrismaAlertToDTO(a, undefined, movieMetaBySlug.get(a.movieId))
      ),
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

    const {
      city,
      movieId,
      movieTitle,
      theatreIds,
      theatreNames,
      targetDate,
      email,
    } = parsed.data;

    const theatreCheck = await validateTheatreIdsForCity(city, theatreIds);
    if (!theatreCheck.valid) {
      return NextResponse.json(
        {
          error: `Selected theatre(s) do not belong to ${city}: ${theatreCheck.invalidIds.join(", ")}`,
        },
        { status: 400 }
      );
    }

    // If user entered a custom movie or TMDB ID, resolve immediately if District already lists it
    let resolvedMovieId = movieId;
    if (movieId.startsWith("custom-") || movieId.startsWith("tmdb-")) {
      const cachedMovies = await prisma.cachedMovie.findMany({
        where: { archivedAt: null },
        select: { districtSlug: true, title: true, language: true },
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
        city,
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
        city,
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

    const targetDateLabel = formatDateISOToLabel(targetDate);
    const manageUrl = `${APP_URL}/?city=${encodeURIComponent(
      city
    )}&manageEmail=${encodeURIComponent(
      email
    )}&token=${encodeURIComponent(created.manageToken)}`;

    const mailResult = await sendSingleEmail({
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

    return NextResponse.json(
      {
        alert: mapPrismaAlertToDTO(created),
        duplicate: false,
        emailSent: mailResult.sent,
        emailProvider: mailResult.provider,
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
