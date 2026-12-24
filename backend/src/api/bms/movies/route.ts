import { NextRequest, NextResponse } from "next/server";
import { splitAndSortMovieOptions } from "@/shared/lib/movie-window";
import { prisma } from "@/backend/lib/prisma";
import {
  BMS_MOVIES_RANKED_KEY,
  rankAndSerializeBmsMovies,
  syncBmsMovies,
} from "@/backend/lib/providers/bookmyshow/movies";
import { redis } from "@/backend/lib/redis";
import type { MovieOption } from "@/shared/types/alert";

function formatBucketResponse(
  bucketParam: string | null,
  releasedMovies: MovieOption[],
  upcomingMovies: MovieOption[],
  extra: Record<string, unknown>
) {
  const bucket = (bucketParam || "").toLowerCase();
  if (bucket === "released") {
    return NextResponse.json({
      movies: releasedMovies,
      releasedMovies,
      upcomingMovies: [],
      ...extra,
    });
  }
  if (bucket === "upcoming") {
    return NextResponse.json({
      movies: upcomingMovies,
      releasedMovies: [],
      upcomingMovies,
      ...extra,
    });
  }
  return NextResponse.json({
    movies: [...releasedMovies, ...upcomingMovies],
    releasedMovies,
    upcomingMovies,
    ...extra,
  });
}

export async function GET(request: NextRequest) {
  const forceRefresh =
    request.nextUrl.searchParams.get("refresh") === "true";
  const bucketParam = request.nextUrl.searchParams.get("bucket");
  const now = new Date();

  try {
    if (!forceRefresh && redis) {
      const cached = await redis.get<MovieOption[]>(BMS_MOVIES_RANKED_KEY);
      if (Array.isArray(cached) && cached.length > 0) {
        const { releasedMovies, upcomingMovies } = splitAndSortMovieOptions(
          cached,
          now
        );
        return formatBucketResponse(bucketParam, releasedMovies, upcomingMovies, {
          source: "REDIS_CACHE",
        });
      }
    }

    if (forceRefresh) {
      const synced = await syncBmsMovies({ force: true });
      const { releasedMovies, upcomingMovies } = splitAndSortMovieOptions(
        synced.movies,
        now
      );
      return formatBucketResponse(bucketParam, releasedMovies, upcomingMovies, {
        source: synced.source,
        purgedCount: synced.purgedCount,
      });
    }

    const dbMovies = await prisma.bmsCachedMovie.findMany();
    if (dbMovies.length > 0) {
      const ranked = rankAndSerializeBmsMovies(dbMovies, now);
      if (ranked.length > 0) {
        if (redis) {
          await redis.set(BMS_MOVIES_RANKED_KEY, ranked, { ex: 300 });
        }
        const { releasedMovies, upcomingMovies } = splitAndSortMovieOptions(
          ranked,
          now
        );
        return formatBucketResponse(bucketParam, releasedMovies, upcomingMovies, {
          source: "POSTGRES_CACHE",
        });
      }
    }

    const initialSync = await syncBmsMovies({ force: true });
    const { releasedMovies, upcomingMovies } = splitAndSortMovieOptions(
      initialSync.movies,
      now
    );
    return formatBucketResponse(bucketParam, releasedMovies, upcomingMovies, {
      source: initialSync.source,
      purgedCount: initialSync.purgedCount,
    });
  } catch (error) {
    console.error("GET /api/bms/movies error:", error);
    return NextResponse.json(
      {
        movies: [],
        releasedMovies: [],
        upcomingMovies: [],
        source: "NONE",
        error: "Unable to load live BookMyShow Hyderabad movies.",
      },
      { status: 500 }
    );
  }
}
