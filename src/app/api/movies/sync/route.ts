import { NextResponse } from "next/server";
import {
  flushDistrictMovieCaches,
  syncDistrictMovies,
} from "@/lib/fetcher/district-hyderabad";

export const maxDuration = 60;

export async function POST() {
  try {
    await flushDistrictMovieCaches();
    const result = await syncDistrictMovies({ force: true });

    console.info(
      `[POST /api/movies/sync] source=${result.source} count=${result.count} purged=${result.purgedCount}`
    );

    return NextResponse.json({
      movies: result.movies,
      count: result.count,
      source: result.source,
      purgedCount: result.purgedCount,
    });
  } catch (error) {
    console.error("POST /api/movies/sync error:", error);
    return NextResponse.json(
      {
        movies: [],
        count: 0,
        source: "NONE",
        error: "Failed to sync District Hyderabad movie catalog.",
      },
      { status: 500 }
    );
  }
}
