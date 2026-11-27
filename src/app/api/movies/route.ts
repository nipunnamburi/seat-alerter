import { NextRequest, NextResponse } from "next/server";
import {
  HYD_MOVIES_RANKED_KEY,
  syncHyderabadMovies,
} from "@/lib/fetcher/sync-hyderabad-movies";
import { rankAndSerializeMovies } from "@/lib/movies/rank-movies";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import type { MovieOption } from "@/types/alert";

export async function GET(request: NextRequest) {
  const forceRefresh =
    request.nextUrl.searchParams.get("refresh") === "true";

  try {
    // 1. Fast path: serve serialized ranked list from Upstash Redis (<20ms)
    if (!forceRefresh && redis) {
      const cached = await redis.get<MovieOption[]>(HYD_MOVIES_RANKED_KEY);
      if (Array.isArray(cached) && cached.length > 0) {
        return NextResponse.json({
          movies: cached,
          source: "REDIS_CACHE",
        });
      }
    }

    // 2. Manual refresh triggers live two-tier discovery sync immediately
    if (forceRefresh) {
      const synced = await syncHyderabadMovies({ force: true });
      return NextResponse.json({
        movies: synced.movies,
        source: synced.source,
        purgedCount: synced.purgedCount,
      });
    }

    // 3. Query PostgreSQL CachedMovie and apply relevance filtering + ranking
    const dbMovies = await prisma.cachedMovie.findMany();
    if (dbMovies.length > 0) {
      const ranked = rankAndSerializeMovies(dbMovies);
      if (ranked.length > 0) {
        if (redis) {
          await redis.set(HYD_MOVIES_RANKED_KEY, ranked, { ex: 300 });
        }
        return NextResponse.json({
          movies: ranked,
          source: "POSTGRES_CACHE",
        });
      }
    }

    // 4. Empty or all-stale cache: run live two-tier sync (BMS/District -> TMDB India)
    const initialSync = await syncHyderabadMovies({ force: true });
    return NextResponse.json({
      movies: initialSync.movies,
      source: initialSync.source,
      purgedCount: initialSync.purgedCount,
    });
  } catch (error) {
    console.error("GET /api/movies error:", error);
    return NextResponse.json(
      {
        movies: [],
        source: "NONE",
        error: "Unable to load live Hyderabad movies.",
      },
      { status: 500 }
    );
  }
}
