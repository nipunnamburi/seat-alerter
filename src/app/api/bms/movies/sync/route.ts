import { NextResponse } from "next/server";
import {
  flushBmsMovieCaches,
  syncBmsMovies,
} from "@/lib/providers/bookmyshow/movies";

export const maxDuration = 60;

export async function POST() {
  try {
    await flushBmsMovieCaches();
    const result = await syncBmsMovies({ force: true });

    console.info(
      `[POST /api/bms/movies/sync] source=${result.source} count=${result.count} purged=${result.purgedCount}`
    );

    return NextResponse.json({
      movies: result.movies,
      count: result.count,
      source: result.source,
      purgedCount: result.purgedCount,
    });
  } catch (error) {
    console.error("POST /api/bms/movies/sync error:", error);
    return NextResponse.json(
      {
        movies: [],
        count: 0,
        source: "NONE",
        error: "Failed to sync BookMyShow Hyderabad movie catalog.",
      },
      { status: 500 }
    );
  }
}
