import type {
  CachedMovie,
  MovieBookingStatus,
} from "@prisma/client";
import {
  classifyMovieWindow,
  splitAndSortMovieOptions,
} from "@/shared/lib/movie-window";
import type { BookingAvailability, MovieOption } from "@/shared/types/alert";

export const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;
export const STALE_RELEASE_DAYS = 35;

export function isWithin48Hours(date: Date, now = new Date()): boolean {
  return now.getTime() - date.getTime() < FORTY_EIGHT_HOURS_MS;
}

export function getStaleCutoffDate(now = new Date()): Date {
  return new Date(now.getTime() - STALE_RELEASE_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Checks read-time movie visibility using the IST release-date window
 * (`"UPCOMING"` or `"IN_THEATERS"`, excluding `"EXPIRED"`).
 */
export function isRelevantRelease(
  movie: CachedMovie,
  now = new Date()
): boolean {
  return classifyMovieWindow(movie, now).bucket !== "EXPIRED";
}

export function getLanguagePriority(language: string): number {
  const norm = language.trim().toLowerCase();
  if (norm === "telugu" || norm === "te") return 4;
  if (norm === "hindi" || norm === "hi") return 3;
  if (norm === "english" || norm === "en") return 3;
  if (norm === "tamil" || norm === "ta") return 2;
  if (norm === "malayalam" || norm === "ml") return 2;
  if (norm === "kannada" || norm === "kn") return 1;
  return 0;
}

export function mapBookingStatusToDisplay(
  status: MovieBookingStatus
): BookingAvailability {
  if (status === "BOOKINGS_OPEN") return "Bookings Open";
  if (status === "LIMITED_SHOWS") return "Limited Shows";
  return "Upcoming";
}

function normalizeTitleForDedupe(title: string): string {
  return title
    .toLowerCase()
    .replace(/\(\d{4}\)/g, " ")
    .replace(
      /\((telugu|hindi|english|tamil|malayalam|kannada|japanese|bengali|marathi|punjabi|gujarati|korean|odia|assamese)\)/gi,
      " "
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Serializes and splits movies into:
 * - `releasedMovies`: strictly `"IN_THEATERS"` (newest releaseDate / freshness first)
 * - `upcomingMovies`: strictly `"UPCOMING"` (soonest releaseDate ascending)
 * - `movies`: combined `[...releasedMovies, ...upcomingMovies]`
 */
export function rankAndSplitMovies(
  movies: CachedMovie[],
  now = new Date()
): {
  releasedMovies: MovieOption[];
  upcomingMovies: MovieOption[];
  movies: MovieOption[];
} {
  const suffixedBases = new Set(
    movies
      .filter((m) => m.districtSlug.includes("::"))
      .map((m) => m.districtSlug.split("::")[0])
  );

  // Track active live District titles so any lingering TMDB fallback row never duplicates them
  const activeDistrictTitles = new Set<string>();
  for (const m of movies) {
    if (
      !m.districtSlug.startsWith("tmdb-") &&
      !m.districtSlug.startsWith("custom-") &&
      classifyMovieWindow(m, now).bucket !== "EXPIRED"
    ) {
      const norm = normalizeTitleForDedupe(m.title);
      if (norm) activeDistrictTitles.add(norm);
    }
  }

  const serialized: MovieOption[] = [];

  for (const m of movies) {
    if (
      !m.districtSlug.includes("::") &&
      suffixedBases.has(m.districtSlug)
    ) {
      continue;
    }

    if (
      m.districtSlug.startsWith("tmdb-") &&
      activeDistrictTitles.has(normalizeTitleForDedupe(m.title))
    ) {
      continue;
    }

    const window = classifyMovieWindow(m, now);
    if (window.bucket === "EXPIRED") {
      continue;
    }

    const statusDisplay = mapBookingStatusToDisplay(m.bookingStatus);
    const cleanLabel = (m.releaseLabel || "")
      .replace(/\s*•\s*District Hyderabad/gi, "")
      .replace(/District Hyderabad/gi, "")
      .trim();

    serialized.push({
      id: m.districtSlug,
      districtSlug: m.districtSlug,
      districtUrl: m.districtUrl,
      title: m.title,
      language: m.language,
      bookingStatus: statusDisplay,
      rawBookingStatus: m.bookingStatus,
      releaseLabel: cleanLabel || m.language,
      posterGradient: m.posterGradient,
      posterUrl: m.posterUrl,
      releaseDate: m.releaseDate ? m.releaseDate.toISOString() : null,
      firstSeenAt: m.firstSeenAt.toISOString(),
      lastUpdatedAt: m.lastUpdatedAt.toISOString(),
      activeAlertCount: m.activeAlertCount,
      expiresAt: window.expiresAt ? window.expiresAt.toISOString() : null,
      archivedAt: m.archivedAt ? m.archivedAt.toISOString() : null,
      archiveReason: m.archiveReason ?? null,
      activeTheatreCount: m.activeTheatreCount ?? 0,
      keepActiveOverride: m.keepActiveOverride ?? false,
      windowBucket: window.bucket,
      needsReleaseDate: window.needsReleaseDate,
      endsThisWeekend: window.endsThisWeekend,
    });
  }

  const { releasedMovies, upcomingMovies } = splitAndSortMovieOptions(
    serialized,
    now
  );

  return {
    releasedMovies,
    upcomingMovies,
    movies: [...releasedMovies, ...upcomingMovies],
  };
}

export function rankAndSerializeMovies(
  movies: CachedMovie[],
  now = new Date()
): MovieOption[] {
  return rankAndSplitMovies(movies, now).movies;
}
