import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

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

    const { email, bmsTheatreId, bmsTheatreIds } = parsed.data;
    const normalizedMovieQuery =
      parsed.data.movieQuery && parsed.data.movieQuery.trim().length > 0
        ? parsed.data.movieQuery.trim()
        : null;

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

    const upsertedRows: UpsertedSubscriptionRow[] = [];
    for (const theatre of targetTheatres) {
      const rows = await prisma.$queryRaw<UpsertedSubscriptionRow[]>`
        INSERT INTO bms_watch_subscriptions (
          email,
          bms_theatre_id,
          movie_query,
          is_active
        )
        VALUES (
          ${email},
          ${theatre.id}::uuid,
          ${normalizedMovieQuery},
          true
        )
        ON CONFLICT (email, bms_theatre_id, COALESCE(movie_query, ''))
        DO UPDATE SET is_active = true
        RETURNING
          id,
          email,
          bms_theatre_id AS "bmsTheatreId",
          movie_query AS "movieQuery",
          is_active AS "isActive",
          created_at AS "createdAt",
          (xmax = 0) AS inserted
      `;
      if (rows[0]) {
        upsertedRows.push(rows[0]);
      }
    }

    if (upsertedRows.length === 0) {
      return NextResponse.json(
        { error: "Failed to save BookMyShow alert subscription" },
        { status: 500 }
      );
    }

    const anyCreated = upsertedRows.some((r) => r.inserted);
    const primary = upsertedRows[0];

    return NextResponse.json(
      {
        subscription: {
          id: primary.id,
          email: primary.email,
          bmsTheatreId: primary.bmsTheatreId,
          movieQuery: primary.movieQuery,
          isActive: primary.isActive,
          createdAt: primary.createdAt,
        },
        subscriptionsCount: upsertedRows.length,
        theatre: targetTheatres[0],
        theatres: targetTheatres,
        created: anyCreated,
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
