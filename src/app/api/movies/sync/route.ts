import { NextResponse } from "next/server";
import {
  flushMovieCaches,
  syncHyderabadMovies,
} from "@/lib/fetcher/sync-hyderabad-movies";

export async function POST() {
  try {
    await flushMovieCaches();
    const result = await syncHyderabadMovies({ force: true });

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
        error: "Failed to sync Hyderabad movie catalog.",
      },
      { status: 500 }
    );
  }
}
