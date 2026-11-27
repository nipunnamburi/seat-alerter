import * as cheerio from "cheerio";
import type { MovieBookingStatus } from "@prisma/client";
import {
  getStaleCutoffDate,
  isWithin48Hours,
  rankAndSerializeMovies,
} from "@/lib/movies/rank-movies";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import type { MovieDataSource, MovieOption } from "@/types/alert";

export const HYD_MOVIES_RANKED_KEY = "hyd_movies_ranked";
export const HYD_MOVIES_LAST_SYNC_KEY = "hyd_movies_last_sync";
const RANKED_CACHE_TTL_SECONDS = 300; // 5 minutes
const SYNC_THROTTLE_TTL_SECONDS = 900; // 15 minutes

const ALLOWED_HYD_LANGUAGES = new Set(["telugu", "hindi", "english", "tamil"]);
const LEGACY_MOCK_CODES = [
  "pushpa-2",
  "devara-1",
  "kalki-2898",
  "game-changer",
  "og-they-call-him",
];

const POSTER_GRADIENTS = [
  "from-violet-900/80 via-zinc-900 to-zinc-950",
  "from-emerald-900/80 via-zinc-900 to-zinc-950",
  "from-amber-900/80 via-stone-900 to-zinc-950",
  "from-sky-900/80 via-slate-900 to-zinc-950",
  "from-rose-900/80 via-zinc-900 to-zinc-950",
];

interface DiscoveredMovieInput {
  externalCode: string;
  title: string;
  language: string;
  posterUrl: string | null;
  releaseDate: Date | null;
  bookingStatus: MovieBookingStatus;
  releaseLabel: string;
  posterGradient: string;
}

interface TmdbMovieRaw {
  id: number;
  title?: string;
  original_language?: string;
  poster_path?: string | null;
  release_date?: string;
  popularity?: number;
}

const TMDB_LANG_MAP: Record<string, string> = {
  te: "Telugu",
  hi: "Hindi",
  en: "English",
  ta: "Tamil",
};

function normalizeLanguage(rawLang: string | undefined): string {
  const val = (rawLang || "").trim().toLowerCase();
  if (val === "te" || val.includes("telugu")) return "Telugu";
  if (val === "hi" || val.includes("hindi")) return "Hindi";
  if (val === "en" || val.includes("english")) return "English";
  if (val === "ta" || val.includes("tamil")) return "Tamil";
  return rawLang?.trim() || "Telugu";
}

function formatReleaseShort(date: Date | null, language: string): string {
  if (!date || Number.isNaN(date.getTime())) {
    return `${language} Theatrical`;
  }
  const formatted = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(date);
  return `${formatted} • ${language}`;
}

function parseReleaseDateSafe(raw: string | undefined): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw.includes("T") ? raw : `${raw}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "application/json, text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-IN,en;q=0.9",
    Region: "HYD",
    "x-bms-region": "HYD",
    ...extra,
  };
}

/**
 * Primary Source A: BookMyShow Hyderabad Now Showing & Coming Soon endpoints.
 */
async function fetchBookMyShowHyderabad(): Promise<DiscoveredMovieInput[]> {
  const collected = new Map<string, DiscoveredMovieInput>();
  const endpoints: { url: string; status: MovieBookingStatus }[] = [
    {
      url: "https://in.bookmyshow.com/api/explore/v1/discover/movies-hyderabad?region=HYD",
      status: "BOOKINGS_OPEN",
    },
    {
      url: "https://in.bookmyshow.com/api/explore/v1/discover/upcoming-movies-hyderabad?region=HYD",
      status: "COMING_SOON",
    },
    {
      url: "https://in.bookmyshow.com/explore/movies-hyderabad",
      status: "BOOKINGS_OPEN",
    },
    {
      url: "https://in.bookmyshow.com/explore/upcoming-movies-hyderabad",
      status: "COMING_SOON",
    },
  ];

  for (const ep of endpoints) {
    try {
      const res = await fetch(ep.url, {
        headers: buildHeaders({ Cookie: "region=HYD; regionName=Hyderabad;" }),
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (!res.ok) continue;

      const contentType = res.headers.get("content-type") || "";
      const text = await res.text();
      if (!text || text.length < 50) continue;

      if (contentType.includes("application/json") || text.trim().startsWith("{")) {
        try {
          const json = JSON.parse(text) as Record<string, unknown>;
          const listings = (
            (json.listings as unknown[]) ||
            (json.events as unknown[]) ||
            (json.cards as unknown[]) ||
            []
          ) as Record<string, unknown>[];

          listings.forEach((item, idx) => {
            const title = String(item.title || item.EventTitle || "").trim();
            const codeMatch = String(
              item.eventCode || item.EventCode || item.id || ""
            ).match(/ET\d+/i);
            const code = codeMatch?.[0]?.toUpperCase();
            if (!title || !code) return;

            const language = normalizeLanguage(
              String(item.language || item.EventLanguage || "Telugu")
            );
            if (!ALLOWED_HYD_LANGUAGES.has(language.toLowerCase())) return;

            const releaseDate = parseReleaseDateSafe(
              String(item.releaseDate || item.EventReleaseDate || "")
            );
            const posterUrl =
              typeof item.posterUrl === "string"
                ? item.posterUrl
                : typeof item.imageUrl === "string"
                  ? item.imageUrl
                  : null;

            collected.set(code, {
              externalCode: code,
              title,
              language,
              posterUrl,
              releaseDate,
              bookingStatus: ep.status,
              releaseLabel: formatReleaseShort(releaseDate, language),
              posterGradient: POSTER_GRADIENTS[idx % POSTER_GRADIENTS.length],
            });
          });
        } catch {
          // Ignore malformed JSON
        }
      } else {
        const $ = cheerio.load(text);
        $("a[href*='/movies/']").each((idx, el) => {
          const href = $(el).attr("href") || "";
          const codeMatch = href.match(/(ET\d+)/i);
          if (!codeMatch) return;

          const code = codeMatch[1].toUpperCase();
          const title =
            $(el)
              .find("h3, h4, [data-testid='movie-title']")
              .first()
              .text()
              .trim() ||
            $(el).attr("title")?.trim() ||
            "";
          if (!title || title.length < 2) return;

          const language = normalizeLanguage(
            $(el).find("[data-testid='movie-language']").text().trim() || "Telugu"
          );
          if (!ALLOWED_HYD_LANGUAGES.has(language.toLowerCase())) return;

          const posterUrl = $(el).find("img").first().attr("src") || null;

          if (!collected.has(code)) {
            collected.set(code, {
              externalCode: code,
              title,
              language,
              posterUrl,
              releaseDate: null,
              bookingStatus: ep.status,
              releaseLabel: formatReleaseShort(null, language),
              posterGradient: POSTER_GRADIENTS[idx % POSTER_GRADIENTS.length],
            });
          }
        });
      }
    } catch {
      // Blocked or timed out: continue to next endpoint
    }
  }

  return Array.from(collected.values());
}

/**
 * Primary Source B: District Hyderabad movie listings.
 */
async function fetchDistrictHyderabad(): Promise<DiscoveredMovieInput[]> {
  const collected = new Map<string, DiscoveredMovieInput>();
  const urls = [
    "https://www.district.in/movies/hyderabad",
    "https://www.district.in/movies/coming-soon-hyderabad",
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: buildHeaders({ "x-city": "hyderabad" }),
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (!res.ok) continue;
      const html = await res.text();
      if (!html) continue;

      const $ = cheerio.load(html);
      const isComingSoon = url.includes("coming-soon");

      $("a[href*='/movies/']").each((idx, el) => {
        const href = $(el).attr("href") || "";
        const slugMatch = href.match(/\/movies\/([a-z0-9-]+)/i);
        const title =
          $(el).find("h3, h4, p").first().text().trim() ||
          $(el).attr("title")?.trim() ||
          "";
        if (!slugMatch || !title || title.length < 2) return;

        const code = `dist-${slugMatch[1].toLowerCase()}`;
        const posterUrl = $(el).find("img").first().attr("src") || null;

        if (!collected.has(code)) {
          collected.set(code, {
            externalCode: code,
            title,
            language: "Telugu",
            posterUrl,
            releaseDate: null,
            bookingStatus: isComingSoon ? "COMING_SOON" : "BOOKINGS_OPEN",
            releaseLabel: formatReleaseShort(null, "Telugu"),
            posterGradient: POSTER_GRADIENTS[idx % POSTER_GRADIENTS.length],
          });
        }
      });
    } catch {
      // Blocked or timed out
    }
  }

  return Array.from(collected.values());
}

/**
 * Reliable Fallback: TMDB India Theatrical API (`/3/discover/movie`).
 * Automatically filters to theatrical releases in India across te|hi|en|ta from -30d to +90d.
 */
async function fetchTmdbIndiaTheatrical(
  now = new Date()
): Promise<DiscoveredMovieInput[]> {
  const tmdbKey = process.env.TMDB_API_KEY?.trim();
  if (!tmdbKey) {
    console.warn(
      "[syncHyderabadMovies] TMDB_API_KEY is not set; skipping TMDB India theatrical fallback."
    );
    return [];
  }

  const gteDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];
  const lteDate = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];
  const todayIso = now.toISOString().split("T")[0];

  const isBearerToken = tmdbKey.startsWith("eyJ");
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(isBearerToken ? { Authorization: `Bearer ${tmdbKey}` } : {}),
  };

  const queryConfigs = [
    // Dedicated Telugu theatrical query to ensure Hyderabad core language coverage
    {
      region: "IN",
      with_release_type: "3",
      "primary_release_date.gte": gteDate,
      "primary_release_date.lte": lteDate,
      with_original_language: "te",
      sort_by: "popularity.desc",
      page: "1",
    },
    // Multi-language India theatrical query (te|hi|en|ta)
    {
      region: "IN",
      with_release_type: "3",
      "primary_release_date.gte": gteDate,
      "primary_release_date.lte": lteDate,
      with_original_language: "te|hi|en|ta",
      sort_by: "popularity.desc",
      page: "1",
    },
  ];

  const collected = new Map<string, DiscoveredMovieInput>();

  for (const paramsObj of queryConfigs) {
    try {
      const params = new URLSearchParams(paramsObj);
      if (!isBearerToken) {
        params.set("api_key", tmdbKey);
      }

      const url = `https://api.themoviedb.org/3/discover/movie?${params.toString()}`;
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });

      if (!res.ok) {
        console.error(
          `[syncHyderabadMovies] TMDB /discover/movie returned HTTP ${res.status}`
        );
        continue;
      }

      const data = (await res.json()) as { results?: TmdbMovieRaw[] };
      const results = data.results ?? [];

      results.forEach((m, idx) => {
        if (!m.id || !m.title) return;
        const externalCode = `tmdb-${m.id}`;
        if (collected.has(externalCode)) return;

        const langCode = (m.original_language || "te").toLowerCase();
        const language = TMDB_LANG_MAP[langCode] || "Telugu";
        const releaseDate = parseReleaseDateSafe(m.release_date);
        const releaseIso = m.release_date || "";
        const bookingStatus: MovieBookingStatus =
          releaseIso && releaseIso <= todayIso ? "BOOKINGS_OPEN" : "COMING_SOON";

        collected.set(externalCode, {
          externalCode,
          title: m.title.trim(),
          language,
          posterUrl: m.poster_path
            ? `https://image.tmdb.org/t/p/w342${m.poster_path}`
            : null,
          releaseDate,
          bookingStatus,
          releaseLabel: formatReleaseShort(releaseDate, language),
          posterGradient: POSTER_GRADIENTS[idx % POSTER_GRADIENTS.length],
        });
      });
    } catch (err) {
      console.error("[syncHyderabadMovies] TMDB fetch failed:", err);
    }
  }

  return Array.from(collected.values());
}

/**
 * Purges stale movies (>35 days old unless BOOKINGS_OPEN) and any legacy static mock entries
 * when live discovery returns real movies.
 */
async function purgeStaleCachedMovies(
  now: Date,
  hasLiveCatalog: boolean
): Promise<number> {
  const cutoff = getStaleCutoffDate(now);
  const deletedStale = await prisma.cachedMovie.deleteMany({
    where: {
      AND: [
        { releaseDate: { lt: cutoff } },
        { bookingStatus: { not: "BOOKINGS_OPEN" } },
      ],
    },
  });

  let deletedLegacyCount = 0;
  if (hasLiveCatalog) {
    const deletedLegacy = await prisma.cachedMovie.deleteMany({
      where: { externalCode: { in: LEGACY_MOCK_CODES } },
    });
    deletedLegacyCount = deletedLegacy.count;
  }

  return deletedStale.count + deletedLegacyCount;
}

export async function flushMovieCaches(): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(HYD_MOVIES_RANKED_KEY, HYD_MOVIES_LAST_SYNC_KEY);
  } catch {
    // Non-fatal cache flush error
  }
}

export async function invalidateRankedMoviesCache(): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(HYD_MOVIES_RANKED_KEY);
  } catch {
    // Non-fatal cache invalidation error
  }
}

/**
 * Two-tier live Hyderabad movie sync:
 * 1. Primary: BookMyShow / District Hyderabad live endpoints
 * 2. Fallback: TMDB India Theatrical API (region=IN, with_release_type=3, te|hi|en|ta)
 * Purges stale (>35d) records, upserts into CachedMovie, and writes `hyd_movies_ranked` to Redis.
 */
export async function syncHyderabadMovies(options?: {
  force?: boolean;
}): Promise<{
  synced: boolean;
  source: MovieDataSource;
  count: number;
  purgedCount: number;
  movies: MovieOption[];
}> {
  const now = new Date();

  if (!options?.force && redis) {
    const recentlySynced = await redis.get<string>(HYD_MOVIES_LAST_SYNC_KEY);
    const cachedRanked = await redis.get<MovieOption[]>(HYD_MOVIES_RANKED_KEY);
    if (recentlySynced && Array.isArray(cachedRanked) && cachedRanked.length > 0) {
      return {
        synced: false,
        source: "REDIS_CACHE",
        count: cachedRanked.length,
        purgedCount: 0,
        movies: cachedRanked,
      };
    }
  }

  let source: MovieDataSource = "NONE";
  let discovered: DiscoveredMovieInput[] = [];

  const bmsMovies = await fetchBookMyShowHyderabad();
  if (bmsMovies.length > 0) {
    discovered = bmsMovies;
    source = "BMS_LIVE";
  } else {
    const districtMovies = await fetchDistrictHyderabad();
    if (districtMovies.length > 0) {
      discovered = districtMovies;
      source = "DISTRICT_LIVE";
    } else {
      const tmdbMovies = await fetchTmdbIndiaTheatrical(now);
      if (tmdbMovies.length > 0) {
        discovered = tmdbMovies;
        source = "TMDB_INDIA_FALLBACK";
      }
    }
  }

  console.info(
    `[syncHyderabadMovies] source=${source} discovered=${discovered.length}`
  );

  const purgedCount = await purgeStaleCachedMovies(now, discovered.length > 0);

  // Compute real-time alert demand per movieId
  const demandGroups = await prisma.alert.groupBy({
    by: ["movieId"],
    where: { status: "MONITORING" },
    _count: { _all: true },
  });
  const demandByMovie = new Map<string, number>();
  for (const row of demandGroups) {
    demandByMovie.set(row.movieId, row._count._all);
  }

  for (const item of discovered) {
    const existing = await prisma.cachedMovie.findUnique({
      where: { externalCode: item.externalCode },
    });

    const activeAlertCount = demandByMovie.get(item.externalCode) ?? 0;

    if (!existing) {
      await prisma.cachedMovie.create({
        data: {
          externalCode: item.externalCode,
          title: item.title,
          language: item.language,
          posterUrl: item.posterUrl,
          releaseDate: item.releaseDate,
          bookingStatus: item.bookingStatus,
          firstSeenAt: now,
          isNewArrival: true,
          activeAlertCount,
          releaseLabel: item.releaseLabel,
          posterGradient: item.posterGradient,
        },
      });
    } else {
      const transitionedToOpen =
        existing.bookingStatus === "COMING_SOON" &&
        item.bookingStatus === "BOOKINGS_OPEN";

      await prisma.cachedMovie.update({
        where: { externalCode: item.externalCode },
        data: {
          title: item.title,
          language: item.language,
          posterUrl: item.posterUrl ?? existing.posterUrl,
          releaseDate: item.releaseDate ?? existing.releaseDate,
          bookingStatus: item.bookingStatus,
          isNewArrival: isWithin48Hours(existing.firstSeenAt, now),
          activeAlertCount,
          releaseLabel: item.releaseLabel || existing.releaseLabel,
          ...(transitionedToOpen ? { lastUpdatedAt: now } : {}),
        },
      });
    }
  }

  const allCached = await prisma.cachedMovie.findMany();
  const ranked = rankAndSerializeMovies(allCached, now);

  if (redis) {
    if (ranked.length > 0) {
      await redis.set(HYD_MOVIES_RANKED_KEY, ranked, {
        ex: RANKED_CACHE_TTL_SECONDS,
      });
    }
    await redis.set(HYD_MOVIES_LAST_SYNC_KEY, now.toISOString(), {
      ex: SYNC_THROTTLE_TTL_SECONDS,
    });
  }

  return {
    synced: true,
    source,
    count: ranked.length,
    purgedCount,
    movies: ranked,
  };
}
