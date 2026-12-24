import {
  computeMovieSweepPlan,
  getMinActiveTheatres,
  type MovieExpirySweepSummary,
} from "@/shared/lib/movie-expiry";
import { prisma } from "@/backend/lib/prisma";
import { redis } from "@/backend/lib/redis";

const DISTRICT_RANKED_CACHE_KEY = "hyd_movies_ranked";
const BMS_RANKED_CACHE_KEY = "bms_movies_ranked";

function groupSlugsByCount(
  countsBySlug: Map<string, number>
): { count: number; slugs: string[] }[] {
  const byCount = new Map<number, string[]>();
  for (const [slug, count] of countsBySlug.entries()) {
    const safeCount = Math.max(0, Math.floor(count));
    let slugs = byCount.get(safeCount);
    if (!slugs) {
      slugs = [];
      byCount.set(safeCount, slugs);
    }
    slugs.push(slug);
  }
  return Array.from(byCount.entries()).map(([count, slugs]) => ({
    count,
    slugs,
  }));
}

export async function batchUpdateDistrictTheatreCounts(
  countsBySlug: Map<string, number>
): Promise<void> {
  if (countsBySlug.size === 0) return;
  const groups = groupSlugsByCount(countsBySlug);
  await Promise.all(
    groups.map(({ count, slugs }) =>
      prisma.cachedMovie.updateMany({
        where: { districtSlug: { in: slugs } },
        data: { activeTheatreCount: count },
      })
    )
  );
}

export async function batchUpdateBmsTheatreCounts(
  countsBySlug: Map<string, number>
): Promise<void> {
  if (countsBySlug.size === 0) return;
  const groups = groupSlugsByCount(countsBySlug);
  await Promise.all(
    groups.map(({ count, slugs }) =>
      prisma.bmsCachedMovie.updateMany({
        where: { bmsSlug: { in: slugs } },
        data: { activeTheatreCount: count },
      })
    )
  );
}

/**
 * Isolated soft-archival sweep for District's `CachedMovie` table.
 * Batches `updateMany` queries to stay fast on Vercel Hobby.
 */
export async function runDistrictMovieExpirySweep(
  now: Date = new Date(),
  minTheatres: number = getMinActiveTheatres()
): Promise<MovieExpirySweepSummary> {
  const movies = await prisma.cachedMovie.findMany({
    select: {
      id: true,
      releaseDate: true,
      firstSeenAt: true,
      expiresAt: true,
      archivedAt: true,
      archiveReason: true,
      activeTheatreCount: true,
      keepActiveOverride: true,
    },
  });

  const plan = computeMovieSweepPlan(movies, now, minTheatres);

  const ops: Promise<unknown>[] = [];

  for (const group of plan.expiresAtUpdates) {
    ops.push(
      prisma.cachedMovie.updateMany({
        where: { id: { in: group.ids } },
        data: { expiresAt: group.expiresAt },
      })
    );
  }

  for (const group of plan.archiveUpdates) {
    ops.push(
      prisma.cachedMovie.updateMany({
        where: { id: { in: group.ids }, archivedAt: null },
        data: { archivedAt: now, archiveReason: group.reason },
      })
    );
  }

  if (plan.reactivateIds.length > 0) {
    ops.push(
      prisma.cachedMovie.updateMany({
        where: { id: { in: plan.reactivateIds } },
        data: { archivedAt: null, archiveReason: null },
      })
    );
  }

  if (ops.length > 0) {
    await Promise.all(ops);
    if (redis && (plan.summary.archived > 0 || plan.summary.reactivated > 0)) {
      await redis.del(DISTRICT_RANKED_CACHE_KEY).catch(() => {});
    }
  }

  console.info("[District Movie Expiry Sweep]", plan.summary);
  return plan.summary;
}

/**
 * Isolated soft-archival sweep for BookMyShow's `bms_cached_movies` table.
 * Never reads from or writes to District tables.
 */
export async function runBmsMovieExpirySweep(
  now: Date = new Date(),
  minTheatres: number = getMinActiveTheatres()
): Promise<MovieExpirySweepSummary> {
  const movies = await prisma.bmsCachedMovie.findMany({
    select: {
      id: true,
      releaseDate: true,
      firstSeenAt: true,
      expiresAt: true,
      archivedAt: true,
      archiveReason: true,
      activeTheatreCount: true,
      keepActiveOverride: true,
    },
  });

  const plan = computeMovieSweepPlan(movies, now, minTheatres);

  const ops: Promise<unknown>[] = [];

  for (const group of plan.expiresAtUpdates) {
    ops.push(
      prisma.bmsCachedMovie.updateMany({
        where: { id: { in: group.ids } },
        data: { expiresAt: group.expiresAt },
      })
    );
  }

  for (const group of plan.archiveUpdates) {
    ops.push(
      prisma.bmsCachedMovie.updateMany({
        where: { id: { in: group.ids }, archivedAt: null },
        data: { archivedAt: now, archiveReason: group.reason },
      })
    );
  }

  if (plan.reactivateIds.length > 0) {
    ops.push(
      prisma.bmsCachedMovie.updateMany({
        where: { id: { in: plan.reactivateIds } },
        data: { archivedAt: null, archiveReason: null },
      })
    );
  }

  if (ops.length > 0) {
    await Promise.all(ops);
    if (redis && (plan.summary.archived > 0 || plan.summary.reactivated > 0)) {
      await redis.del(BMS_RANKED_CACHE_KEY).catch(() => {});
    }
  }

  console.info("[BookMyShow Movie Expiry Sweep]", plan.summary);
  return plan.summary;
}
