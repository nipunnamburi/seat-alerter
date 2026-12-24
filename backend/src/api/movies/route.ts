import { NextRequest, NextResponse } from "next/server";
import {
  HYD_MOVIES_RANKED_KEY,
  syncDistrictMovies,
} from "@/backend/lib/fetcher/district-hyderabad";
import { splitAndSortMovieOptions } from "@/shared/lib/movie-window";
import { rankAndSplitMovies } from "@/backend/lib/movies/rank-movies";
import { prisma } from "@/backend/lib/prisma";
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
    // 1. Fast path: serve serialized ranked list from Upstash Redis (<20ms), re-classified at read time
    if (!forceRefresh && redis) {
      const cached = await redis.get<MovieOption[]>(HYD_MOVIES_RANKED_KEY);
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

    // 2. Manual refresh triggers live District discovery sync immediately
    if (forceRefresh) {
      const synced = await syncDistrictMovies({ force: true });
      const { releasedMovies, upcomingMovies } = splitAndSortMovieOptions(
        synced.movies,
        now
      );
      return formatBucketResponse(bucketParam, releasedMovies, upcomingMovies, {
        source: synced.source,
        purgedCount: synced.purgedCount,
      });
    }

    // 3. Query PostgreSQL CachedMovie and apply IST release-date window classification
    const dbMovies = await prisma.cachedMovie.findMany();
    if (dbMovies.length > 0) {
      const { releasedMovies, upcomingMovies, movies } = rankAndSplitMovies(
        dbMovies,
        now
      );
      if (movies.length > 0) {
        if (redis) {
          await redis.set(HYD_MOVIES_RANKED_KEY, movies, { ex: 300 });
        }
        return formatBucketResponse(bucketParam, releasedMovies, upcomingMovies, {
          source: "POSTGRES_CACHE",
        });
      }
    }

    // 4. Empty or all-stale cache: run District catalog sync (+ TMDB backup if blocked)
    const initialSync = await syncDistrictMovies({ force: true });
    const { releasedMovies, upcomingMovies } = splitAndSortMovieOptions(
      initialSync.movies,
      now
    );
    return formatBucketResponse(bucketParam, releasedMovies, upcomingMovies, {
      source: initialSync.source,
      purgedCount: initialSync.purgedCount,
    });
  } catch (error) {
    console.error("GET /api/movies error:", error);
    return NextResponse.json(
      {
        movies: [],
        releasedMovies: [],
        upcomingMovies: [],
        source: "NONE",
        error: "Unable to load live Hyderabad movies.",
      },
      { status: 500 }
    );
  }
}
