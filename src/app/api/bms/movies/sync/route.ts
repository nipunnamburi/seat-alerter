import { NextResponse } from "next/server";
import { splitAndSortMovieOptions } from "@/lib/movie-window";
import {
  flushBmsMovieCaches,
  syncBmsMovies,
} from "@/lib/providers/bookmyshow/movies";

export const maxDuration = 60;

export async function POST() {
  try {
    await flushBmsMovieCaches();
    const result = await syncBmsMovies({ force: true });
    const { releasedMovies, upcomingMovies } = splitAndSortMovieOptions(
      result.movies,
      new Date()
    );

    console.info(
      `[POST /api/bms/movies/sync] source=${result.source} released=${releasedMovies.length} upcoming=${upcomingMovies.length} archived=${result.purgedCount}`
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
    console.error("POST /api/bms/movies/sync error:", error);
    return NextResponse.json(
      {
        movies: [],
        releasedMovies: [],
        upcomingMovies: [],
        count: 0,
        source: "NONE",
        error: "Failed to sync BookMyShow Hyderabad movie catalog.",
      },
      { status: 500 }
    );
  }
}
