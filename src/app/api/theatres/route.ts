import { NextResponse } from "next/server";
import { DISTRICT_THEATRES } from "@/data/district-theatres";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const dbTheatres = await prisma.theatre.findMany({
      orderBy: [{ locality: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    });

    if (dbTheatres.length > 0) {
      return NextResponse.json({
        theatres: dbTheatres,
        source: "DATABASE",
      });
    }

    return NextResponse.json({
      theatres: DISTRICT_THEATRES,
      source: "STATIC_FALLBACK",
    });
  } catch (error) {
    console.error("GET /api/theatres error:", error);
    return NextResponse.json({
      theatres: DISTRICT_THEATRES,
      source: "STATIC_FALLBACK",
    });
  }
}
