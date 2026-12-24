import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { parseCityCode } from "@/shared/lib/cities";
import { prisma } from "@/backend/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const city = parseCityCode(searchParams.get("city"));
    const rawQuery = (searchParams.get("q") ?? "").trim();
    const rawArea = (searchParams.get("area") ?? "").trim();

    const parsedPage = Number.parseInt(searchParams.get("page") ?? "1", 10);
    const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

    const parsedLimit = Number.parseInt(searchParams.get("limit") ?? "30", 10);
    const limit =
      Number.isFinite(parsedLimit) && parsedLimit > 0
        ? Math.min(parsedLimit, 200)
        : 30;

    const where: Prisma.BmsTheatreWhereInput = {
      city,
      isActive: true,
    };

    if (rawArea && rawArea.toLowerCase() !== "all") {
      where.areaOrLocality = {
        equals: rawArea,
        mode: "insensitive",
      };
    }

    if (rawQuery) {
      where.OR = [
        { name: { contains: rawQuery, mode: "insensitive" } },
        { normalizedName: { contains: rawQuery.toLowerCase(), mode: "insensitive" } },
        { areaOrLocality: { contains: rawQuery, mode: "insensitive" } },
        { bmsVenueCode: { contains: rawQuery, mode: "insensitive" } },
      ];
    }

    const [total, theatres, areaRows] = await Promise.all([
      prisma.bmsTheatre.count({ where }),
      prisma.bmsTheatre.findMany({
        where,
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          city: true,
          bmsVenueCode: true,
          name: true,
          normalizedName: true,
          areaOrLocality: true,
          locality: true,
          localityLabel: true,
          venueType: true,
          sortOrder: true,
          formatTags: true,
          keywords: true,
          latitude: true,
          longitude: true,
          sourceUrl: true,
          isActive: true,
          lastSyncedAt: true,
        },
      }),
      prisma.bmsTheatre.findMany({
        where: {
          city,
          isActive: true,
          areaOrLocality: { not: null },
        },
        distinct: ["areaOrLocality"],
        orderBy: { areaOrLocality: "asc" },
        select: { areaOrLocality: true },
      }),
    ]);

    const areas = areaRows
      .map((r) => r.areaOrLocality)
      .filter((a): a is string => Boolean(a && a.trim()));

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return NextResponse.json({
      city,
      theatres,
      total,
      page,
      totalPages,
      areas,
    });
  } catch (error) {
    console.error("GET /api/bms/theatres error:", error);
    return NextResponse.json(
      { error: "Failed to fetch BookMyShow theatres" },
      { status: 500 }
    );
  }
}
