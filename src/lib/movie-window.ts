export const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000; // UTC+05:30
export const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

export type MovieWindowBucket = "UPCOMING" | "IN_THEATERS" | "EXPIRED";

export interface MovieWindowInput {
  releaseDate?: Date | string | null;
  firstSeenAt?: Date | string | null;
  createdAt?: Date | string | null;
  expiresAt?: Date | string | null;
  archivedAt?: Date | string | null;
  archiveReason?: string | null;
  keepActiveOverride?: boolean | null;
  bookingStatus?: string | null;
  activeTheatreCount?: number | null;
}

export interface MovieWindowResult {
  bucket: MovieWindowBucket;
  expiresAt: Date | null;
  needsReleaseDate: boolean;
  endsThisWeekend: boolean;
}

function toValidDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Computes the start (00:00:00.000 IST) and end (23:59:59.999 IST)
 * of `now`'s calendar day in IST (UTC+05:30), returned as UTC Date objects.
 */
export function getISTDayBounds(now: Date = new Date()): {
  startOfTodayIST: Date;
  endOfTodayIST: Date;
} {
  const istShifted = new Date(now.getTime() + IST_OFFSET_MS);
  const year = istShifted.getUTCFullYear();
  const month = istShifted.getUTCMonth();
  const day = istShifted.getUTCDate();

  const startOfTodayIST = new Date(
    Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS
  );
  const endOfTodayIST = new Date(
    Date.UTC(year, month, day, 23, 59, 59, 999) - IST_OFFSET_MS
  );

  return { startOfTodayIST, endOfTodayIST };
}

/**
 * Computes the end of the 3rd theatrical weekend in IST (UTC+05:30):
 * - Anchors strictly to the first Friday on or after `releaseDate` in IST (Day 0).
 * - Weekend 1: Fri (0), Sat (1), Sun (2)
 * - Weekend 2: Fri (7), Sat (8), Sun (9)
 * - Weekend 3: Fri (14), Sat (15), Sun (16)
 * - Cutoff: Monday 00:00:00.000 IST (Day 17), returned as a UTC Date.
 */
export function getThirdWeekendExpiryIST(releaseDate: Date): Date {
  const istShifted = new Date(releaseDate.getTime() + IST_OFFSET_MS);
  const year = istShifted.getUTCFullYear();
  const month = istShifted.getUTCMonth();
  const day = istShifted.getUTCDate();
  const dayOfWeek = istShifted.getUTCDay(); // 0=Sun .. 5=Fri .. 6=Sat

  const daysToFirstFriday = (5 - dayOfWeek + 7) % 7;
  const expiryIstMidnightAsUtcMs = Date.UTC(
    year,
    month,
    day + daysToFirstFriday + 17,
    0,
    0,
    0,
    0
  );

  return new Date(expiryIstMidnightAsUtcMs - IST_OFFSET_MS);
}

/**
 * Classifies a movie into `"UPCOMING"`, `"IN_THEATERS"`, or `"EXPIRED"`
 * using IST calendar day boundaries and 3rd-weekend expiry anchored strictly
 * to `releaseDate` (never `createdAt` / `firstSeenAt` when `releaseDate` is available).
 */
export function classifyMovieWindow(
  movie: MovieWindowInput,
  now: Date = new Date()
): MovieWindowResult {
  const releaseDate = toValidDate(movie.releaseDate);
  const fallbackAnchor =
    toValidDate(movie.firstSeenAt) ?? toValidDate(movie.createdAt);
  const needsReleaseDate = releaseDate === null;

  const anchor = releaseDate ?? fallbackAnchor;
  const thirdWeekendExpiry = anchor
    ? getThirdWeekendExpiryIST(anchor)
    : toValidDate(movie.expiresAt);

  if (movie.keepActiveOverride === true) {
    return {
      bucket: "IN_THEATERS",
      expiresAt: thirdWeekendExpiry,
      needsReleaseDate,
      endsThisWeekend: false,
    };
  }

  const archivedAt = toValidDate(movie.archivedAt);
  if (archivedAt !== null) {
    return {
      bucket: "EXPIRED",
      expiresAt: thirdWeekendExpiry,
      needsReleaseDate,
      endsThisWeekend: false,
    };
  }

  if (thirdWeekendExpiry && now.getTime() >= thirdWeekendExpiry.getTime()) {
    return {
      bucket: "EXPIRED",
      expiresAt: thirdWeekendExpiry,
      needsReleaseDate,
      endsThisWeekend: false,
    };
  }

  if (releaseDate !== null) {
    const { endOfTodayIST } = getISTDayBounds(now);
    if (releaseDate.getTime() > endOfTodayIST.getTime()) {
      return {
        bucket: "UPCOMING",
        expiresAt: thirdWeekendExpiry,
        needsReleaseDate: false,
        endsThisWeekend: false,
      };
    }

    const endsThisWeekend =
      thirdWeekendExpiry !== null &&
      thirdWeekendExpiry.getTime() - now.getTime() <= THREE_DAYS_MS;

    return {
      bucket: "IN_THEATERS",
      expiresAt: thirdWeekendExpiry,
      needsReleaseDate: false,
      endsThisWeekend,
    };
  }

  // Fallback for rows missing releaseDate: avoid dropping unreleased TBA movies into Released.
  const isComingSoon =
    movie.bookingStatus === "COMING_SOON" ||
    movie.bookingStatus === "Upcoming";
  const endsThisWeekend =
    !isComingSoon &&
    thirdWeekendExpiry !== null &&
    thirdWeekendExpiry.getTime() - now.getTime() <= THREE_DAYS_MS;

  return {
    bucket: isComingSoon ? "UPCOMING" : "IN_THEATERS",
    expiresAt: thirdWeekendExpiry,
    needsReleaseDate: true,
    endsThisWeekend,
  };
}

/**
 * Formats a release date ISO string as a short IST label (e.g., "Dec 25").
 */
export function formatMovieReleaseShortIST(
  releaseDate: Date | string | null | undefined
): string | null {
  const parsed = toValidDate(releaseDate);
  if (!parsed) return null;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
  }).format(parsed);
}

/**
 * Language priority helper shared between sorting buckets.
 */
function getLangWeight(language: string | undefined): number {
  const norm = (language || "").trim().toLowerCase();
  if (norm === "telugu" || norm === "te") return 4;
  if (norm === "hindi" || norm === "hi") return 3;
  if (norm === "english" || norm === "en") return 3;
  if (norm === "tamil" || norm === "ta") return 2;
  if (norm === "malayalam" || norm === "ml") return 2;
  if (norm === "kannada" || norm === "kn") return 1;
  return 0;
}

/**
 * Re-classifies and sorts already-serialized MovieOption items (e.g. from Redis cache)
 * at read time into `releasedMovies` and `upcomingMovies`.
 */
export function splitAndSortMovieOptions<
  T extends {
    id: string;
    language?: string;
    bookingStatus?: string;
    rawBookingStatus?: string;
    releaseDate?: string | null;
    firstSeenAt?: string | null;
    lastUpdatedAt?: string | null;
    expiresAt?: string | null;
    archivedAt?: string | null;
    keepActiveOverride?: boolean;
    activeAlertCount?: number;
    windowBucket?: "UPCOMING" | "IN_THEATERS";
    needsReleaseDate?: boolean;
    endsThisWeekend?: boolean;
  }
>(
  items: T[],
  now: Date = new Date()
): {
  releasedMovies: T[];
  upcomingMovies: T[];
  expiredIds: string[];
} {
  const releasedMovies: T[] = [];
  const upcomingMovies: T[] = [];
  const expiredIds: string[] = [];

  for (const item of items) {
    const window = classifyMovieWindow(
      {
        releaseDate: item.releaseDate,
        firstSeenAt: item.firstSeenAt,
        expiresAt: item.expiresAt,
        archivedAt: item.archivedAt,
        keepActiveOverride: item.keepActiveOverride,
        bookingStatus: item.rawBookingStatus ?? item.bookingStatus,
      },
      now
    );

    if (window.bucket === "EXPIRED") {
      expiredIds.push(item.id);
      continue;
    }

    const enriched: T = {
      ...item,
      expiresAt: window.expiresAt ? window.expiresAt.toISOString() : item.expiresAt ?? null,
      windowBucket: window.bucket,
      needsReleaseDate: window.needsReleaseDate,
      endsThisWeekend: window.endsThisWeekend,
    };

    if (window.bucket === "UPCOMING") {
      upcomingMovies.push(enriched);
    } else {
      releasedMovies.push(enriched);
    }
  }

  // Released: newest releaseDate first, then BOOKINGS_OPEN, language priority, freshness
  releasedMovies.sort((a, b) => {
    const aRel = toValidDate(a.releaseDate)?.getTime() ?? 0;
    const bRel = toValidDate(b.releaseDate)?.getTime() ?? 0;
    if (aRel !== bRel) return bRel - aRel;

    const aOpen =
      a.rawBookingStatus === "BOOKINGS_OPEN" ||
      a.bookingStatus === "Bookings Open";
    const bOpen =
      b.rawBookingStatus === "BOOKINGS_OPEN" ||
      b.bookingStatus === "Bookings Open";
    if (aOpen !== bOpen) return aOpen ? -1 : 1;

    const langDiff = getLangWeight(b.language) - getLangWeight(a.language);
    if (langDiff !== 0) return langDiff;

    const aUpd = toValidDate(a.lastUpdatedAt ?? a.firstSeenAt)?.getTime() ?? 0;
    const bUpd = toValidDate(b.lastUpdatedAt ?? b.firstSeenAt)?.getTime() ?? 0;
    return bUpd - aUpd;
  });

  // Upcoming: soonest releaseDate ascending (nulls last), then language priority, alert demand
  upcomingMovies.sort((a, b) => {
    const aRel = toValidDate(a.releaseDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bRel = toValidDate(b.releaseDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (aRel !== bRel) return aRel - bRel;

    const langDiff = getLangWeight(b.language) - getLangWeight(a.language);
    if (langDiff !== 0) return langDiff;

    const demandDiff = (b.activeAlertCount ?? 0) - (a.activeAlertCount ?? 0);
    if (demandDiff !== 0) return demandDiff;

    const aSeen = toValidDate(a.firstSeenAt)?.getTime() ?? 0;
    const bSeen = toValidDate(b.firstSeenAt)?.getTime() ?? 0;
    return bSeen - aSeen;
  });

  return { releasedMovies, upcomingMovies, expiredIds };
}
