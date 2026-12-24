import { NextRequest, NextResponse } from "next/server";
import { BENGALURU_DISTRICT_THEATRES } from "@/shared/data/bengaluru-theatres";
import { DISTRICT_THEATRES } from "@/shared/data/district-theatres";
import { parseCityCode, type CityCode } from "@/shared/lib/cities";
import { prisma } from "@/backend/lib/prisma";

function getStaticTheatresForCity(city: CityCode) {
  return city === "bengaluru"
    ? BENGALURU_DISTRICT_THEATRES
    : DISTRICT_THEATRES.map((t) => ({ ...t, city: "hyderabad" as const }));
}

export async function GET(request: NextRequest) {
  const city = parseCityCode(request.nextUrl.searchParams.get("city"));

  try {
    const dbTheatres = await prisma.theatre.findMany({
      where: { city },
      orderBy: [{ locality: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    });

    if (dbTheatres.length > 0) {
      return NextResponse.json({
        city,
        theatres: dbTheatres.map((t) => ({
          id: t.slug,
          city: parseCityCode(t.city),
          name: t.name,
          area: t.area,
          locality: t.locality,
          localityLabel: t.localityLabel,
          venueType: t.venueType,
          formatTags: t.formatTags,
          keywords: t.keywords,
          latitude: t.latitude,
          longitude: t.longitude,
        })),
        source: "DATABASE",
      });
    }

    return NextResponse.json({
      city,
      theatres: getStaticTheatresForCity(city),
      source: "STATIC_FALLBACK",
    });
  } catch (error) {
    console.error("GET /api/theatres error:", error);
    return NextResponse.json({
      city,
      theatres: getStaticTheatresForCity(city),
      source: "STATIC_FALLBACK",
    });
  }
}
