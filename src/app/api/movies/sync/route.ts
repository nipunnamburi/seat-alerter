import { NextResponse } from "next/server";
import {
  flushDistrictMovieCaches,
  syncDistrictMovies,
} from "@/lib/fetcher/district-hyderabad";
import { splitAndSortMovieOptions } from "@/lib/movie-window";

export const maxDuration = 60;

export async function POST() {
  try {
    await flushDistrictMovieCaches();
    const result = await syncDistrictMovies({ force: true });
    const { releasedMovies, upcomingMovies } = splitAndSortMovieOptions(
      result.movies,
      new Date()
    );

    console.info(
      `[POST /api/movies/sync] source=${result.source} released=${releasedMovies.length} upcoming=${upcomingMovies.length} archived=${result.purgedCount}`
    );

    return NextResponse.json({
      movies: [...releasedMovies, ...upcomingMovies],
      releasedMovies,
      upcomingMovies,
      count: releasedMovies.length + upcomingMovies.length,
      source: result.source,
      purgedCount: result.purgedCount,
    });
  } catch (error) {
    console.error("POST /api/movies/sync error:", error);
    return NextResponse.json(
      {
        movies: [],
        releasedMovies: [],
        upcomingMovies: [],
        count: 0,
        source: "NONE",
        error: "Failed to sync District Hyderabad movie catalog.",
      },
      { status: 500 }
    );
  }
}
