import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const createBmsAlertSchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email address is required"),
  bmsTheatreId: z.string().uuid("Valid BookMyShow theatre ID is required"),
  movieQuery: z
    .string()
    .trim()
    .max(140, "Movie filter must be 140 characters or less")
    .optional()
    .nullable(),
});

interface UpsertedSubscriptionRow {
  id: string;
  email: string;
  bmsTheatreId: string;
  movieQuery: string | null;
  isActive: boolean;
  createdAt: Date;
  inserted: boolean;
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

    const { email, bmsTheatreId } = parsed.data;
    const normalizedMovieQuery =
      parsed.data.movieQuery && parsed.data.movieQuery.trim().length > 0
        ? parsed.data.movieQuery.trim()
        : null;

    const theatre = await prisma.bmsTheatre.findFirst({
      where: { id: bmsTheatreId, isActive: true },
      select: {
        id: true,
        bmsVenueCode: true,
        name: true,
        areaOrLocality: true,
      },
    });

    if (!theatre) {
      return NextResponse.json(
        { error: "BookMyShow theatre not found" },
        { status: 404 }
      );
    }

    const rows = await prisma.$queryRaw<UpsertedSubscriptionRow[]>`
      INSERT INTO bms_watch_subscriptions (
        email,
        bms_theatre_id,
        movie_query,
        is_active
      )
      VALUES (
        ${email},
        ${bmsTheatreId}::uuid,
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

    const subscription = rows[0];
    if (!subscription) {
      return NextResponse.json(
        { error: "Failed to save BookMyShow alert subscription" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        subscription: {
          id: subscription.id,
          email: subscription.email,
          bmsTheatreId: subscription.bmsTheatreId,
          movieQuery: subscription.movieQuery,
          isActive: subscription.isActive,
          createdAt: subscription.createdAt,
        },
        theatre,
        created: subscription.inserted,
      },
      { status: subscription.inserted ? 201 : 200 }
    );
  } catch (error) {
    console.error("POST /api/bms/alerts error:", error);
    return NextResponse.json(
      { error: "Failed to save BookMyShow alert" },
      { status: 500 }
    );
  }
}
