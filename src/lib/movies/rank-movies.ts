import type {
  CachedMovie,
  MovieBookingStatus,
} from "@prisma/client";
import type { BookingAvailability, MovieOption } from "@/types/alert";

export const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;
export const STALE_RELEASE_DAYS = 35;

export function isWithin48Hours(date: Date, now = new Date()): boolean {
  return now.getTime() - date.getTime() < FORTY_EIGHT_HOURS_MS;
}

export function getStaleCutoffDate(now = new Date()): Date {
  return new Date(now.getTime() - STALE_RELEASE_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Excludes movies released more than 35 days ago unless they currently have BOOKINGS_OPEN in Hyderabad.
 */
export function isRelevantRelease(movie: CachedMovie, now = new Date()): boolean {
  if (movie.bookingStatus === "BOOKINGS_OPEN") return true;
  if (!movie.releaseDate) return true;
  return movie.releaseDate.getTime() >= getStaleCutoffDate(now).getTime();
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

export function formatRelativeDiscoveredTime(
  firstSeenAt: Date,
  now = new Date()
): string {
  const diffMs = Math.max(0, now.getTime() - firstSeenAt.getTime());
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "Added just now";
  if (minutes < 60) return `Added ${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Added ${hours}h ago`;

  const days = Math.floor(hours / 24);
  return `Added ${days}d ago`;
}

export function mapBookingStatusToDisplay(
  status: MovieBookingStatus
): BookingAvailability {
  if (status === "BOOKINGS_OPEN") return "Bookings Open";
  if (status === "LIMITED_SHOWS") return "Limited Shows";
  return "Not Open Yet";
}

function getTier(movie: CachedMovie, now: Date): number {
  if (isWithin48Hours(movie.firstSeenAt, now)) return 1;
  if (movie.bookingStatus === "BOOKINGS_OPEN") return 2;
  if (movie.bookingStatus === "COMING_SOON") return 3;
  return 4;
}

/**
 * Deterministic freshness + Hyderabad regional relevance ranking:
 * 1. Newly Discovered (firstSeenAt < 48h): Telugu/Pan-India boost, then firstSeenAt DESC
 * 2. Bookings Open (BOOKINGS_OPEN): Telugu/Pan-India boost, then lastUpdatedAt DESC
 * 3. Upcoming (COMING_SOON): Telugu/Pan-India boost, nearest releaseDate ASC, then activeAlertCount DESC
 * 4. Remaining (LIMITED_SHOWS): language priority, activeAlertCount DESC, lastUpdatedAt DESC
 */
export function rankAndSerializeMovies(
  movies: CachedMovie[],
  now = new Date()
): MovieOption[] {
  const relevant = movies.filter((m) => isRelevantRelease(m, now));

  const sorted = [...relevant].sort((a, b) => {
    const tierA = getTier(a, now);
    const tierB = getTier(b, now);
    if (tierA !== tierB) return tierA - tierB;

    const langA = getLanguagePriority(a.language);
    const langB = getLanguagePriority(b.language);
    if (langA !== langB) return langB - langA;

    if (tierA === 1) {
      return b.firstSeenAt.getTime() - a.firstSeenAt.getTime();
    }

    if (tierA === 2) {
      return b.lastUpdatedAt.getTime() - a.lastUpdatedAt.getTime();
    }

    if (tierA === 3) {
      const aTime = a.releaseDate
        ? a.releaseDate.getTime()
        : Number.MAX_SAFE_INTEGER;
      const bTime = b.releaseDate
        ? b.releaseDate.getTime()
        : Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;
      if (b.activeAlertCount !== a.activeAlertCount) {
        return b.activeAlertCount - a.activeAlertCount;
      }
      return b.firstSeenAt.getTime() - a.firstSeenAt.getTime();
    }

    if (b.activeAlertCount !== a.activeAlertCount) {
      return b.activeAlertCount - a.activeAlertCount;
    }
    return b.lastUpdatedAt.getTime() - a.lastUpdatedAt.getTime();
  });

  return sorted.map((m) => {
    const isNew = isWithin48Hours(m.firstSeenAt, now);
    return {
      id: m.districtSlug,
      districtSlug: m.districtSlug,
      districtUrl: m.districtUrl,
      title: m.title,
      language: m.language,
      bookingStatus: mapBookingStatusToDisplay(m.bookingStatus),
      rawBookingStatus: m.bookingStatus,
      releaseLabel: m.releaseLabel || mapBookingStatusToDisplay(m.bookingStatus),
      posterGradient: m.posterGradient,
      posterUrl: m.posterUrl,
      releaseDate: m.releaseDate ? m.releaseDate.toISOString() : null,
      firstSeenAt: m.firstSeenAt.toISOString(),
      lastUpdatedAt: m.lastUpdatedAt.toISOString(),
      isNew,
      relativeDiscoveredTime: formatRelativeDiscoveredTime(m.firstSeenAt, now),
      activeAlertCount: m.activeAlertCount,
    };
  });
}
