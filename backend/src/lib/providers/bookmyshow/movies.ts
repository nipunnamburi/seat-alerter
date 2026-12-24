import * as cheerio from "cheerio";
import type { BmsCachedMovie, BmsMovieBookingStatus } from "@prisma/client";
import { getThirdWeekendExpiryIST } from "@/shared/lib/movie-expiry";
import { runBmsMovieExpirySweep } from "@/backend/lib/movie-expiry-sweep";
import {
  isWithin48Hours,
  rankAndSerializeMovies,
} from "@/backend/lib/movies/rank-movies";
import { prisma } from "@/backend/lib/prisma";
import { performBmsFetch, detectBlockedResponse } from "@/backend/lib/providers/bookmyshow/client";
import { redis } from "@/backend/lib/redis";
import type { MovieDataSource, MovieOption } from "@/shared/types/alert";

export const BMS_MOVIES_RANKED_KEY = "bms_movies_ranked";
export const BMS_MOVIES_LAST_SYNC_KEY = "bms_movies_last_sync";
const BMS_EXPLORE_MOVIES_URL =
  "https://in.bookmyshow.com/explore/movies-hyderabad";
const RANKED_CACHE_TTL_SECONDS = 300;
const SYNC_THROTTLE_TTL_SECONDS = 300;

const TMDB_LANG_MAP: Record<string, string> = {
  te: "Telugu",
  hi: "Hindi",
  en: "English",
  ta: "Tamil",
  ml: "Malayalam",
  kn: "Kannada",
  ja: "Japanese",
};

const POSTER_GRADIENTS = [
  "from-rose-900/80 via-zinc-900 to-zinc-950",
  "from-amber-900/80 via-stone-900 to-zinc-950",
  "from-emerald-900/80 via-zinc-900 to-zinc-950",
  "from-sky-900/80 via-slate-900 to-zinc-950",
  "from-violet-900/80 via-zinc-900 to-zinc-950",
];

interface DiscoveredBmsMovie {
  bmsSlug: string;
  bmsUrl: string;
  title: string;
  language: string;
  posterUrl: string | null;
  releaseDate: Date | null;
  bookingStatus: BmsMovieBookingStatus;
  releaseLabel: string;
  posterGradient: string;
}

interface TmdbMovieRaw {
  id: number;
  title?: string;
  original_language?: string;
  poster_path?: string | null;
  release_date?: string;
}

function slugifyText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function normalizeLanguage(raw: string | undefined): string {
  const val = (raw || "").trim().toLowerCase();
  if (val === "te" || val.includes("telugu")) return "Telugu";
  if (val === "hi" || val.includes("hindi")) return "Hindi";
  if (val === "en" || val.includes("english")) return "English";
  if (val === "ta" || val.includes("tamil")) return "Tamil";
  if (val === "ml" || val.includes("malayalam")) return "Malayalam";
  if (val === "kn" || val.includes("kannada")) return "Kannada";
  if (!val) return "Telugu";
  return val.charAt(0).toUpperCase() + val.slice(1);
}

function pickGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return POSTER_GRADIENTS[hash % POSTER_GRADIENTS.length];
}

export function encodeBmsSlugWithLanguage(
  baseSlug: string,
  language: string
): string {
  const sepIdx = baseSlug.indexOf("::");
  const cleanBase = sepIdx === -1 ? baseSlug : baseSlug.slice(0, sepIdx);
  const langSlug = slugifyText(language);
  if (!langSlug || langSlug === "custom") return cleanBase;
  return `${cleanBase}::${langSlug}`;
}

export function rankAndSerializeBmsMovies(
  movies: BmsCachedMovie[],
  now = new Date()
): MovieOption[] {
  return rankAndSerializeMovies(
    movies.map((m) => ({
      id: m.id,
      city: m.city,
      districtSlug: m.bmsSlug,
      districtUrl: m.bmsUrl,
      title: m.title,
      language: m.language,
      posterUrl: m.posterUrl,
      releaseDate: m.releaseDate,
      bookingStatus: m.bookingStatus,
      firstSeenAt: m.firstSeenAt,
      lastUpdatedAt: m.lastUpdatedAt,
      isNewArrival: m.isNewArrival,
      activeAlertCount: m.activeAlertCount,
      releaseLabel: m.releaseLabel,
      posterGradient: m.posterGradient,
      archivedAt: m.archivedAt,
      archiveReason: m.archiveReason,
      expiresAt: m.expiresAt,
      activeTheatreCount: m.activeTheatreCount,
      keepActiveOverride: m.keepActiveOverride,
    })),
    now
  );
}

export async function invalidateBmsMoviesCache(): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(BMS_MOVIES_RANKED_KEY);
  } catch {
    // Non-fatal
  }
}

export async function flushBmsMovieCaches(): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(BMS_MOVIES_RANKED_KEY, BMS_MOVIES_LAST_SYNC_KEY);
  } catch {
    // Non-fatal
  }
}

function extractLanguageHint(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes("telugu")) return "Telugu";
  if (lower.includes("hindi")) return "Hindi";
  if (lower.includes("english")) return "English";
  if (lower.includes("tamil")) return "Tamil";
  if (lower.includes("malayalam")) return "Malayalam";
  if (lower.includes("kannada")) return "Kannada";
  return "Telugu";
}

function extractMoviesFromBmsHtml(html: string): DiscoveredBmsMovie[] {
  if (!html || !html.trim()) return [];
  const discovered: DiscoveredBmsMovie[] = [];
  const seen = new Set<string>();

  try {
    const $ = cheerio.load(html);

    $('script[type="application/ld+json"]').each((_, el) => {
      const raw = $(el).html();
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as unknown;
        const items = Array.isArray(parsed)
          ? parsed
          : (parsed as { itemListElement?: unknown[] })?.itemListElement ?? [
              parsed,
            ];
        for (const entry of items) {
          const obj = (
            (entry as { item?: unknown })?.item ?? entry
          ) as Record<string, unknown>;
          if (!obj || typeof obj !== "object") continue;
          const name = typeof obj.name === "string" ? obj.name.trim() : "";
          const url = typeof obj.url === "string" ? obj.url.trim() : "";
          if (!name || !url.includes("/movies/")) continue;

          const lang = normalizeLanguage(
            typeof obj.inLanguage === "string" ? obj.inLanguage : "Telugu"
          );
          const slugMatch = url.match(/\/movies\/([^/?#]+)/i);
          const baseSlug = slugMatch?.[1] || slugifyText(name);
          const bmsSlug = encodeBmsSlugWithLanguage(baseSlug, lang);
          if (seen.has(bmsSlug)) continue;
          seen.add(bmsSlug);

          const fullUrl = url.startsWith("http")
            ? url
            : `https://in.bookmyshow.com${url.startsWith("/") ? "" : "/"}${url}`;
          const image =
            typeof obj.image === "string" ? obj.image : null;

          discovered.push({
            bmsSlug,
            bmsUrl: fullUrl,
            title: name,
            language: lang,
            posterUrl: image,
            releaseDate: null,
            bookingStatus: "BOOKINGS_OPEN",
            releaseLabel: lang,
            posterGradient: pickGradient(bmsSlug),
          });
        }
      } catch {
        // Ignore invalid JSON-LD
      }
    });

    if (discovered.length === 0) {
      $('a[href*="/movies/"]').each((_, el) => {
        const $el = $(el);
        const href = ($el.attr("href") || "").trim();
        const title =
          $el
            .find("h3, h4, [class*='title'], [class*='name']")
            .first()
            .text()
            .trim() ||
          $el.attr("title")?.trim() ||
          "";
        if (!href || !title || title.length < 2) return;

        const cardText = $el.text().replace(/\s+/g, " ").trim();
        const lang = extractLanguageHint(cardText);
        const isComingSoon =
          cardText.toLowerCase().includes("coming soon") ||
          cardText.toLowerCase().includes("upcoming");

        const slugMatch =
          href.match(/\/hyderabad\/movies\/[^/]+\/([A-Z0-9]+)/i) ||
          href.match(/\/movies\/([^/?#]+)/i);
        const baseSlug = slugMatch?.[1] || slugifyText(title);
        const bmsSlug = encodeBmsSlugWithLanguage(baseSlug, lang);
        if (seen.has(bmsSlug)) return;
        seen.add(bmsSlug);

        const fullUrl = href.startsWith("http")
          ? href
          : `https://in.bookmyshow.com${href.startsWith("/") ? "" : "/"}${href}`;
        const img = $el.find("img").first().attr("src") || null;

        discovered.push({
          bmsSlug,
          bmsUrl: fullUrl,
          title,
          language: lang,
          posterUrl: img && img.startsWith("http") ? img : null,
          releaseDate: null,
          bookingStatus: isComingSoon ? "COMING_SOON" : "BOOKINGS_OPEN",
          releaseLabel: lang,
          posterGradient: pickGradient(bmsSlug),
        });
      });
    }
  } catch (err) {
    console.warn("[BookMyShow movies] Parse warning:", err);
  }

  return discovered;
}

async function fetchTmdbIndiaMoviesFallback(
  now = new Date()
): Promise<DiscoveredBmsMovie[]> {
  const tmdbKey = process.env.TMDB_API_KEY?.trim();
  if (!tmdbKey) return [];

  const today = new Date(now);
  const futureDate = new Date(today);
  futureDate.setDate(today.getDate() + 45);
  const pastDate = new Date(today);
  pastDate.setDate(today.getDate() - 21);

  const todayStr = today.toISOString().split("T")[0];
  const futureStr = futureDate.toISOString().split("T")[0];
  const pastStr = pastDate.toISOString().split("T")[0];

  const endpoints = [
    {
      url: `https://api.themoviedb.org/3/discover/movie?api_key=${encodeURIComponent(
        tmdbKey
      )}&region=IN&with_release_type=3|2&primary_release_date.gte=${todayStr}&primary_release_date.lte=${futureStr}&sort_by=popularity.desc&page=1`,
      status: "COMING_SOON" as BmsMovieBookingStatus,
    },
    {
      url: `https://api.themoviedb.org/3/discover/movie?api_key=${encodeURIComponent(
        tmdbKey
      )}&region=IN&with_release_type=3|2&primary_release_date.gte=${pastStr}&primary_release_date.lte=${todayStr}&sort_by=popularity.desc&page=1`,
      status: "BOOKINGS_OPEN" as BmsMovieBookingStatus,
    },
  ];

  const collected: DiscoveredBmsMovie[] = [];
  const seen = new Set<string>();

  for (const ep of endpoints) {
    try {
      const res = await fetch(ep.url, {
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { results?: TmdbMovieRaw[] };
      for (const m of json.results ?? []) {
        const title = m.title?.trim();
        if (!title) continue;
        const lang = TMDB_LANG_MAP[m.original_language || ""] || "Hindi";
        const slug = `tmdb-${m.id}-${slugifyText(title)}`;
        if (seen.has(slug)) continue;
        seen.add(slug);

        const parsedReleaseDate = m.release_date
          ? new Date(m.release_date)
          : null;
        const validReleaseDate =
          parsedReleaseDate && !Number.isNaN(parsedReleaseDate.getTime())
            ? parsedReleaseDate
            : null;
        // Skip TMDB fallback movies whose 3rd theatrical weekend has already ended
        if (
          validReleaseDate &&
          validReleaseDate.getTime() <= now.getTime() &&
          now.getTime() >= getThirdWeekendExpiryIST(validReleaseDate).getTime()
        ) {
          continue;
        }
        collected.push({
          bmsSlug: slug,
          bmsUrl: BMS_EXPLORE_MOVIES_URL,
          title,
          language: lang,
          posterUrl: m.poster_path
            ? `https://image.tmdb.org/t/p/w342${m.poster_path}`
            : null,
          releaseDate: validReleaseDate,
          bookingStatus: ep.status,
          releaseLabel: lang,
          posterGradient: pickGradient(slug),
        });
      }
    } catch {
      // Ignore TMDB transient error
    }
  }

  return collected;
}

export async function syncBmsMovies(options?: {
  force?: boolean;
}): Promise<{
  synced: boolean;
  source: MovieDataSource;
  count: number;
  purgedCount: number;
  movies: MovieOption[];
}> {
  if (!options?.force && redis) {
    const recentlySynced = await redis.get<string>(BMS_MOVIES_LAST_SYNC_KEY);
    if (recentlySynced) {
      const cachedDb = await prisma.bmsCachedMovie.findMany();
      const ranked = rankAndSerializeBmsMovies(cachedDb);
      return {
        synced: false,
        source: ranked.length > 0 ? "REDIS_CACHE" : "NONE",
        count: ranked.length,
        purgedCount: 0,
        movies: ranked,
      };
    }
  }

  let discovered: DiscoveredBmsMovie[] = [];
  let source: MovieDataSource = "NONE";

  try {
    const res = await performBmsFetch(BMS_EXPLORE_MOVIES_URL);
    const html = await res.text();
    const blockCheck = detectBlockedResponse(res.status, html);
    if (!blockCheck.blocked && res.ok) {
      const parsed = extractMoviesFromBmsHtml(html);
      if (parsed.length > 0) {
        discovered = parsed;
        source = "BMS_LIVE";
      }
    }
  } catch {
    // Fallback to TMDB below
  }

  const now = new Date();

  if (discovered.length === 0) {
    const tmdb = await fetchTmdbIndiaMoviesFallback(now);
    if (tmdb.length > 0) {
      discovered = tmdb;
      source = "TMDB_INDIA_FALLBACK";
    }
  }

  const existingRows = await prisma.bmsCachedMovie.findMany({
    select: {
      bmsSlug: true,
      firstSeenAt: true,
      releaseDate: true,
      expiresAt: true,
      posterUrl: true,
    },
  });
  const existingBySlug = new Map(existingRows.map((r) => [r.bmsSlug, r]));

  const toCreate: {
    bmsSlug: string;
    bmsUrl: string;
    title: string;
    language: string;
    posterUrl: string | null;
    releaseDate: Date | null;
    expiresAt: Date;
    bookingStatus: BmsMovieBookingStatus;
    releaseLabel: string;
    posterGradient: string;
    firstSeenAt: Date;
    isNewArrival: boolean;
  }[] = [];

  const toUpdate: {
    bmsSlug: string;
    data: {
      bmsUrl: string;
      title: string;
      language: string;
      posterUrl: string | null;
      releaseDate: Date | null;
      expiresAt?: Date;
      bookingStatus: BmsMovieBookingStatus;
      releaseLabel: string;
      posterGradient: string;
      isNewArrival: boolean;
    };
  }[] = [];

  for (const item of discovered) {
    const existing = existingBySlug.get(item.bmsSlug);
    if (!existing) {
      toCreate.push({
        bmsSlug: item.bmsSlug,
        bmsUrl: item.bmsUrl,
        title: item.title,
        language: item.language,
        posterUrl: item.posterUrl,
        releaseDate: item.releaseDate,
        expiresAt: getThirdWeekendExpiryIST(item.releaseDate ?? now),
        bookingStatus: item.bookingStatus,
        releaseLabel: item.releaseLabel,
        posterGradient: item.posterGradient,
        firstSeenAt: now,
        isNewArrival: true,
      });
    } else {
      const resolvedReleaseDate = item.releaseDate ?? existing.releaseDate;
      const shouldRecomputeExpiry =
        !existing.expiresAt ||
        (item.releaseDate &&
          (!existing.releaseDate ||
            item.releaseDate.getTime() !== existing.releaseDate.getTime()));

      toUpdate.push({
        bmsSlug: item.bmsSlug,
        data: {
          bmsUrl: item.bmsUrl,
          title: item.title,
          language: item.language,
          posterUrl: item.posterUrl ?? existing.posterUrl,
          releaseDate: resolvedReleaseDate,
          ...(shouldRecomputeExpiry
            ? {
                expiresAt: getThirdWeekendExpiryIST(
                  resolvedReleaseDate ?? existing.firstSeenAt
                ),
              }
            : {}),
          bookingStatus: item.bookingStatus,
          releaseLabel: item.releaseLabel,
          posterGradient: item.posterGradient,
          isNewArrival: isWithin48Hours(existing.firstSeenAt, now),
        },
      });
    }
  }

  if (toCreate.length > 0) {
    await prisma.bmsCachedMovie.createMany({
      data: toCreate,
      skipDuplicates: true,
    });
  }

  const BATCH_SIZE = 10;
  for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
    const batch = toUpdate.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map((entry) =>
        prisma.bmsCachedMovie.update({
          where: { bmsSlug: entry.bmsSlug },
          data: entry.data,
        })
      )
    );
  }

  const sweepSummary = await runBmsMovieExpirySweep(now);

  await prisma.$executeRaw`
    WITH counts AS (
      SELECT m.id, count(a.id)::int AS active
      FROM bms_cached_movies m
      LEFT JOIN bms_alerts a ON a.movie_id = m.bms_slug AND a.status = 'MONITORING'
      GROUP BY m.id
    )
    UPDATE bms_cached_movies m SET active_alert_count = counts.active
    FROM counts WHERE m.id = counts.id AND m.active_alert_count <> counts.active
  `;
  const allMovies = await prisma.bmsCachedMovie.findMany();
  const ranked = rankAndSerializeBmsMovies(allMovies, now);

  if (redis) {
    await redis
      .set(BMS_MOVIES_RANKED_KEY, ranked, { ex: RANKED_CACHE_TTL_SECONDS })
      .catch(() => {});
    await redis
      .set(BMS_MOVIES_LAST_SYNC_KEY, now.toISOString(), {
        ex: SYNC_THROTTLE_TTL_SECONDS,
      })
      .catch(() => {});
  }

  return {
    synced: true,
    source: source === "NONE" && ranked.length > 0 ? "POSTGRES_CACHE" : source,
    count: ranked.length,
    purgedCount: sweepSummary.archived,
    movies: ranked,
  };
}

export function findBmsCachedMovieByTitle(
  movieTitle: string,
  cachedMovies: { bmsSlug: string; title: string; language: string }[]
): { bmsSlug: string; title: string; language: string } | null {
  const cleanedTitle = movieTitle
    .replace(/\s*\([^()]+\)\s*$/, "")
    .trim()
    .toLowerCase();
  if (!cleanedTitle) return null;

  return (
    cachedMovies.find((m) => m.title.toLowerCase() === cleanedTitle) ||
    cachedMovies.find((m) => m.title.toLowerCase().includes(cleanedTitle)) ||
    null
  );
}
