import {
  IST_OFFSET_MS,
  classifyMovieWindow,
  getThirdWeekendExpiryIST,
} from "@/shared/lib/movie-window";

export { IST_OFFSET_MS, getThirdWeekendExpiryIST };

export const DEFAULT_MIN_ACTIVE_THEATRES = 3;

export const ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED = "THIRD_WEEKEND_EXPIRED";
export const ARCHIVE_REASON_LOW_THEATRE_COUNT = "LOW_THEATRE_COUNT";

export type MovieArchiveReason =
  | typeof ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED
  | typeof ARCHIVE_REASON_LOW_THEATRE_COUNT
  | string;

export interface MovieExpiryInput {
  releaseDate?: Date | null;
  firstSeenAt?: Date | null;
  createdAt?: Date | null;
  expiresAt?: Date | null;
  archivedAt?: Date | null;
  archiveReason?: string | null;
  activeTheatreCount?: number | null;
  keepActiveOverride?: boolean | null;
  bookingStatus?: string | null;
}

export interface MovieEligibilityResult {
  eligible: boolean;
  reason?: string;
}

export interface SweepMovieRecord extends MovieExpiryInput {
  id: string;
}

export interface MovieExpirySweepSummary {
  scanned: number;
  archived: number;
  reactivated: number;
  skippedOverrides: number;
}

export interface MovieExpirySweepPlan {
  expiresAtUpdates: { ids: string[]; expiresAt: Date }[];
  archiveUpdates: { reason: string; ids: string[] }[];
  reactivateIds: string[];
  summary: MovieExpirySweepSummary;
}

export function getMinActiveTheatres(
  rawValue: string | undefined = process.env.MIN_ACTIVE_THEATRES
): number {
  if (rawValue === undefined || rawValue.trim() === "") {
    return DEFAULT_MIN_ACTIVE_THEATRES;
  }
  const parsed = Number.parseInt(rawValue.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return DEFAULT_MIN_ACTIVE_THEATRES;
  }
  return parsed;
}

/**
 * Resolves the anchor date used for 3rd-weekend expiry:
 * prefers `releaseDate`, falling back to `firstSeenAt` or `createdAt`
 * so no movie remains active indefinitely.
 */
export function getMovieExpiryAnchor(movie: MovieExpiryInput): Date | null {
  return movie.releaseDate ?? movie.firstSeenAt ?? movie.createdAt ?? null;
}

/**
 * Resolves the effective expiry instant for a movie.
 * When `releaseDate` is available, always derives expiry from `releaseDate`
 * (never from `createdAt`/`firstSeenAt` or a stale `expiresAt`).
 */
export function resolveMovieExpiresAt(movie: MovieExpiryInput): Date | null {
  if (
    movie.releaseDate instanceof Date &&
    !Number.isNaN(movie.releaseDate.getTime())
  ) {
    return getThirdWeekendExpiryIST(movie.releaseDate);
  }
  if (
    movie.expiresAt instanceof Date &&
    !Number.isNaN(movie.expiresAt.getTime())
  ) {
    return movie.expiresAt;
  }
  const fallback = movie.firstSeenAt ?? movie.createdAt ?? null;
  if (!fallback || Number.isNaN(fallback.getTime())) {
    return null;
  }
  return getThirdWeekendExpiryIST(fallback);
}

/**
 * Checks whether a movie is eligible to appear in active catalogs & dropdowns.
 *
 * A movie is active if:
 * - `keepActiveOverride === true`, OR
 * - `archivedAt === null` AND:
 *   - `releaseDate > now` (upcoming / advance booking), OR
 *   - (`now < thirdWeekendExpiry` AND `activeTheatreCount >= minTheatres`)
 */
export function isMovieEligible(
  movie: MovieExpiryInput,
  now: Date = new Date(),
  minTheatres: number = getMinActiveTheatres()
): MovieEligibilityResult {
  if (movie.keepActiveOverride === true) {
    return { eligible: true };
  }

  if (movie.archivedAt !== null && movie.archivedAt !== undefined) {
    return {
      eligible: false,
      reason: movie.archiveReason || "ARCHIVED",
    };
  }

  if (
    movie.releaseDate instanceof Date &&
    !Number.isNaN(movie.releaseDate.getTime()) &&
    movie.releaseDate.getTime() > now.getTime()
  ) {
    return { eligible: true };
  }

  const expiry = resolveMovieExpiresAt(movie);
  if (expiry && now.getTime() >= expiry.getTime()) {
    return {
      eligible: false,
      reason: ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED,
    };
  }

  const activeTheatreCount = movie.activeTheatreCount ?? 0;
  if (activeTheatreCount < minTheatres) {
    return {
      eligible: false,
      reason: ARCHIVE_REASON_LOW_THEATRE_COUNT,
    };
  }

  return { eligible: true };
}

/**
 * Pure helper to check whether a serialized MovieOption (e.g., from Redis or localStorage)
 * is still eligible at read time.
 */
export function isSerializedMovieEligible(
  movie: {
    releaseDate?: string | null;
    firstSeenAt?: string | null;
    expiresAt?: string | null;
    archivedAt?: string | null;
    archiveReason?: string | null;
    activeTheatreCount?: number;
    keepActiveOverride?: boolean;
  },
  now: Date = new Date(),
  minTheatres: number = getMinActiveTheatres()
): MovieEligibilityResult {
  const toDate = (val?: string | null): Date | null => {
    if (!val) return null;
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  };

  return isMovieEligible(
    {
      releaseDate: toDate(movie.releaseDate),
      firstSeenAt: toDate(movie.firstSeenAt),
      expiresAt: toDate(movie.expiresAt),
      archivedAt: toDate(movie.archivedAt),
      archiveReason: movie.archiveReason ?? null,
      activeTheatreCount: movie.activeTheatreCount ?? 0,
      keepActiveOverride: movie.keepActiveOverride ?? false,
    },
    now,
    minTheatres
  );
}

/**
 * Pure planner for idempotent batched archival sweeps.
 * - Computes/recomputes `expiresAt` strictly from `releaseDate`
 *   (falling back to `firstSeenAt`/`createdAt` only when `releaseDate` is null).
 * - Archives active movies ONLY when their 3rd-weekend theatrical window has ended
 *   (`classifyMovieWindow(movie, now).bucket === "EXPIRED"`, reason `"THIRD_WEEKEND_EXPIRED"`).
 * - Reactivates previously archived movies if `keepActiveOverride === true`,
 *   or if they were archived by legacy `LOW_THEATRE_COUNT` while still within their window,
 *   or if `releaseDate` was updated back into `"UPCOMING"` / `"IN_THEATERS"`.
 */
export function computeMovieSweepPlan(
  movies: SweepMovieRecord[],
  now: Date = new Date(),
  minTheatres: number = getMinActiveTheatres()
): MovieExpirySweepPlan {
  const expiresByIso = new Map<string, { expiresAt: Date; ids: string[] }>();
  const archiveByReason = new Map<string, string[]>();
  const reactivateIds: string[] = [];

  let skippedOverrides = 0;

  for (const movie of movies) {
    // 1. Backfill or recompute expiresAt strictly from releaseDate when available
    const expectedExpiry = resolveMovieExpiresAt(movie);
    if (
      expectedExpiry &&
      (!movie.expiresAt || movie.expiresAt.getTime() !== expectedExpiry.getTime())
    ) {
      const key = expectedExpiry.toISOString();
      let bucket = expiresByIso.get(key);
      if (!bucket) {
        bucket = { expiresAt: expectedExpiry, ids: [] };
        expiresByIso.set(key, bucket);
      }
      bucket.ids.push(movie.id);
    }

    const isArchived = movie.archivedAt !== null && movie.archivedAt !== undefined;

    // 2. Manual override always stays active (and reactivates if previously archived)
    if (movie.keepActiveOverride === true) {
      skippedOverrides += 1;
      if (isArchived) {
        reactivateIds.push(movie.id);
      }
      continue;
    }

    // Evaluate the window ignoring archivedAt so we can detect reactivations & true expiry
    const activeWindow = classifyMovieWindow(
      { ...movie, archivedAt: null },
      now
    );

    // 3. Previously archived: reactivate if still inside its theatrical window (e.g. legacy LOW_THEATRE_COUNT or updated releaseDate)
    if (isArchived) {
      if (
        activeWindow.bucket !== "EXPIRED" &&
        (movie.archiveReason === ARCHIVE_REASON_LOW_THEATRE_COUNT ||
          (movie.activeTheatreCount ?? 0) >= minTheatres)
      ) {
        reactivateIds.push(movie.id);
      }
      continue;
    }

    // 4. Currently active: soft-archive ONLY once past its 3rd weekend
    if (activeWindow.bucket === "EXPIRED") {
      const reason = ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED;
      let ids = archiveByReason.get(reason);
      if (!ids) {
        ids = [];
        archiveByReason.set(reason, ids);
      }
      ids.push(movie.id);
    }
  }

  const archiveUpdates = Array.from(archiveByReason.entries()).map(
    ([reason, ids]) => ({ reason, ids })
  );
  const archivedCount = archiveUpdates.reduce(
    (sum, group) => sum + group.ids.length,
    0
  );

  return {
    expiresAtUpdates: Array.from(expiresByIso.values()),
    archiveUpdates,
    reactivateIds,
    summary: {
      scanned: movies.length,
      archived: archivedCount,
      reactivated: reactivateIds.length,
      skippedOverrides,
    },
  };
}
