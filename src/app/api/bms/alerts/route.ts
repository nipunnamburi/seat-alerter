import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { formatTheatreSelectionSummary } from "@/data/district-theatres";
import { BmsAlertConfirmedEmail } from "@/emails/BmsAlertConfirmedEmail";
import { formatDateISOToLabel } from "@/lib/alert-mapper";
import { sendSingleEmail } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import { APP_URL } from "@/lib/resend";

const emailQuerySchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email address is required"),
});

const createBmsAlertSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Valid email address is required"),
    bmsTheatreId: z.string().uuid().optional(),
    bmsTheatreIds: z.array(z.string().min(1)).optional(),
    movieQuery: z
      .string()
      .trim()
      .max(140, "Movie filter must be 140 characters or less")
      .optional()
      .nullable(),
    targetDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "targetDate must be YYYY-MM-DD")
      .optional(),
  })
  .refine(
    (data) =>
      Boolean(data.bmsTheatreId) ||
      Boolean(data.bmsTheatreIds && data.bmsTheatreIds.length > 0),
    { message: "At least one BookMyShow theatre must be selected" }
  );

interface UpsertedSubscriptionRow {
  id: string;
  email: string;
  bmsTheatreId: string;
  movieQuery: string | null;
  targetDate: string | null;
  isActive: boolean;
  createdAt: Date;
  inserted: boolean;
}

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

    const subscriptions = await prisma.bmsWatchSubscription.findMany({
      where: {
        email: parsed.data.email,
        isActive: true,
      },
      include: {
        theatre: {
          select: {
            id: true,
            name: true,
            bmsVenueCode: true,
            areaOrLocality: true,
            sourceUrl: true,
          },
        },
        dispatches: {
          orderBy: { sentAt: "desc" },
          take: 1,
          select: { sentAt: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      subscriptions: subscriptions.map((s) => ({
        id: s.id,
        email: s.email,
        bmsTheatreId: s.bmsTheatreId,
        movieQuery: s.movieQuery,
        targetDate: s.targetDate,
        isActive: s.isActive,
        createdAt: s.createdAt,
        theatre: s.theatre,
        lastDispatchedAt: s.dispatches[0]?.sentAt ?? null,
      })),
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
        { error: parsed.error.issues[0]?.message || "Invalid request payload" },
        { status: 400 }
      );
    }

    const { email, bmsTheatreId, bmsTheatreIds, targetDate } = parsed.data;
    const normalizedMovieQuery =
      parsed.data.movieQuery && parsed.data.movieQuery.trim().length > 0
        ? parsed.data.movieQuery.trim()
        : null;
    const normalizedTargetDate = targetDate ?? null;

    const requestedIds = Array.from(
      new Set([
        ...(bmsTheatreId ? [bmsTheatreId] : []),
        ...(bmsTheatreIds ?? []),
      ])
    );

    const includesAny = requestedIds.includes("ANY_THEATRE");

    let targetTheatres: {
      id: string;
      bmsVenueCode: string;
      name: string;
      areaOrLocality: string | null;
    }[];

    if (includesAny) {
      targetTheatres = await prisma.bmsTheatre.findMany({
        where: { isActive: true },
        select: {
          id: true,
          bmsVenueCode: true,
          name: true,
          areaOrLocality: true,
        },
      });
    } else {
      const uuidSchema = z.string().uuid();
      const validIds = requestedIds.filter((id) => uuidSchema.safeParse(id).success);
      if (validIds.length === 0) {
        return NextResponse.json(
          { error: "Valid BookMyShow theatre ID is required" },
          { status: 400 }
        );
      }

      targetTheatres = await prisma.bmsTheatre.findMany({
        where: { id: { in: validIds }, isActive: true },
        select: {
          id: true,
          bmsVenueCode: true,
          name: true,
          areaOrLocality: true,
        },
      });
    }

    if (targetTheatres.length === 0) {
      return NextResponse.json(
        { error: "BookMyShow theatre not found" },
        { status: 404 }
      );
    }

    const upsertedRows = includesAny
      ? await prisma.$queryRaw<UpsertedSubscriptionRow[]>`
          INSERT INTO bms_watch_subscriptions (
            email,
            bms_theatre_id,
            movie_query,
            target_date,
            is_active
          )
          SELECT
            ${email},
            id,
            ${normalizedMovieQuery},
            ${normalizedTargetDate},
            true
          FROM bms_theatres
          WHERE is_active = true
          ON CONFLICT (email, bms_theatre_id, COALESCE(movie_query, ''))
          DO UPDATE SET
            is_active = true,
            target_date = COALESCE(EXCLUDED.target_date, bms_watch_subscriptions.target_date)
          RETURNING
            id,
            email,
            bms_theatre_id AS "bmsTheatreId",
            movie_query AS "movieQuery",
            target_date AS "targetDate",
            is_active AS "isActive",
            created_at AS "createdAt",
            (xmax = 0) AS inserted
        `
      : await (async () => {
          const collected: UpsertedSubscriptionRow[] = [];
          for (const theatre of targetTheatres) {
            const rows = await prisma.$queryRaw<UpsertedSubscriptionRow[]>`
              INSERT INTO bms_watch_subscriptions (
                email,
                bms_theatre_id,
                movie_query,
                target_date,
                is_active
              )
              VALUES (
                ${email},
                ${theatre.id}::uuid,
                ${normalizedMovieQuery},
                ${normalizedTargetDate},
                true
              )
              ON CONFLICT (email, bms_theatre_id, COALESCE(movie_query, ''))
              DO UPDATE SET
                is_active = true,
                target_date = COALESCE(EXCLUDED.target_date, bms_watch_subscriptions.target_date)
              RETURNING
                id,
                email,
                bms_theatre_id AS "bmsTheatreId",
                movie_query AS "movieQuery",
                target_date AS "targetDate",
                is_active AS "isActive",
                created_at AS "createdAt",
                (xmax = 0) AS inserted
            `;
            if (rows[0]) collected.push(rows[0]);
          }
          return collected;
        })();

    if (upsertedRows.length === 0) {
      return NextResponse.json(
        { error: "Failed to save BookMyShow alert subscription" },
        { status: 500 }
      );
    }

    const anyCreated = upsertedRows.some((r) => r.inserted);
    const primary = upsertedRows[0];

    const theatreSummary = includesAny
      ? "Any BookMyShow Theatre (Hyderabad)"
      : formatTheatreSelectionSummary(targetTheatres.map((t) => t.name));
    const displayMovieTitle = normalizedMovieQuery || "Any New Release";
    const targetDateLabel = normalizedTargetDate
      ? formatDateISOToLabel(normalizedTargetDate)
      : "Upcoming Shows";
    const manageUrl = `${APP_URL}/bookmyshow-theatres?manageEmail=${encodeURIComponent(
      email
    )}`;

    let emailSent = false;
    let emailProvider: string | undefined;
    let emailError: string | undefined;

    if (anyCreated) {
      const mailResult = await sendSingleEmail({
        to: email,
        subject: `[BookMyShow] Alert Active: ${displayMovieTitle} at ${theatreSummary}`,
        react: BmsAlertConfirmedEmail({
          movieTitle: displayMovieTitle,
          theatreName: includesAny
            ? "All Hyderabad BookMyShow Theatres"
            : targetTheatres.map((t) => t.name).join(", "),
          targetDateLabel,
          email,
          manageUrl,
        }),
      });
      emailSent = mailResult.sent;
      emailProvider = mailResult.provider;
      emailError = mailResult.error;
    }

    return NextResponse.json(
      {
        subscription: {
          id: primary.id,
          email: primary.email,
          bmsTheatreId: primary.bmsTheatreId,
          movieQuery: primary.movieQuery,
          targetDate: primary.targetDate,
          isActive: primary.isActive,
          createdAt: primary.createdAt,
        },
        subscriptionsCount: upsertedRows.length,
        theatre: targetTheatres[0],
        theatres: targetTheatres,
        created: anyCreated,
        emailSent,
        emailProvider,
        emailError,
      },
      { status: anyCreated ? 201 : 200 }
    );
  } catch (error) {
    console.error("POST /api/bms/alerts error:", error);
    return NextResponse.json(
      { error: "Failed to save BookMyShow alert" },
      { status: 500 }
    );
  }
}
