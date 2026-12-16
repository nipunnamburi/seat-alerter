import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  BMS_MOVIES_RANKED_KEY,
  rankAndSerializeBmsMovies,
  syncBmsMovies,
} from "@/lib/providers/bookmyshow/movies";
import { redis } from "@/lib/redis";
import type { MovieOption } from "@/types/alert";

export async function GET(request: NextRequest) {
  const forceRefresh =
    request.nextUrl.searchParams.get("refresh") === "true";

  try {
    if (!forceRefresh && redis) {
      const cached = await redis.get<MovieOption[]>(BMS_MOVIES_RANKED_KEY);
      if (Array.isArray(cached) && cached.length > 0) {
        return NextResponse.json({
          movies: cached,
          source: "REDIS_CACHE",
        });
      }
    }

    if (forceRefresh) {
      const synced = await syncBmsMovies({ force: true });
      return NextResponse.json({
        movies: synced.movies,
        source: synced.source,
        purgedCount: synced.purgedCount,
      });
    }

    const dbMovies = await prisma.bmsCachedMovie.findMany();
    if (dbMovies.length > 0) {
      const ranked = rankAndSerializeBmsMovies(dbMovies);
      if (ranked.length > 0) {
        if (redis) {
          await redis.set(BMS_MOVIES_RANKED_KEY, ranked, { ex: 300 });
        }
        return NextResponse.json({
          movies: ranked,
          source: "POSTGRES_CACHE",
        });
      }
    }

    const initialSync = await syncBmsMovies({ force: true });
    return NextResponse.json({
      movies: initialSync.movies,
      source: initialSync.source,
      purgedCount: initialSync.purgedCount,
    });
  } catch (error) {
    console.error("GET /api/bms/movies error:", error);
    return NextResponse.json(
      {
        movies: [],
        source: "NONE",
        error: "Unable to load live BookMyShow Hyderabad movies.",
      },
      { status: 500 }
    );
  }
}
