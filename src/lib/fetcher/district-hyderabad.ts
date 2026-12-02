import crypto from "crypto";
import * as cheerio from "cheerio";
import type { MovieBookingStatus } from "@prisma/client";
import {
  ANY_THEATRE_ID,
  DISTRICT_THEATRES,
} from "@/data/district-theatres";
import type { ShowtimeBadge } from "@/emails/TicketsOpenedEmail";
import {
  getStaleCutoffDate,
  isWithin48Hours,
  rankAndSerializeMovies,
} from "@/lib/movies/rank-movies";
import { prisma } from "@/lib/prisma";
import { getDistrictHashKey, redis } from "@/lib/redis";
import type { MovieDataSource, MovieOption, TheatreOption } from "@/types/alert";

export const HYD_MOVIES_RANKED_KEY = "hyd_movies_ranked";
export const HYD_MOVIES_LAST_SYNC_KEY = "hyd_movies_last_sync";
const RANKED_CACHE_TTL_SECONDS = 300; // 5 minutes
const SYNC_THROTTLE_TTL_SECONDS = 300; // 5 minutes (aligned with QStash schedule)

const DISTRICT_BASE_URL = "https://www.district.in";
const DISTRICT_CITY = (process.env.DISTRICT_CITY || "hyderabad").toLowerCase();
export const DISTRICT_HYDERABAD_HOME_URL = `${DISTRICT_BASE_URL}/movies?city=${encodeURIComponent(
  DISTRICT_CITY
)}`;

const TMDB_LANG_MAP: Record<string, string> = {
  te: "Telugu",
  hi: "Hindi",
  en: "English",
  ta: "Tamil",
  ml: "Malayalam",
  kn: "Kannada",
  ja: "Japanese",
};

interface DiscoveredDistrictMovie {
  districtSlug: string;
  districtUrl: string;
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
}

export interface DistrictShowtimeVenue {
  theatreId: string;
  theatreName: string;
  showtimes: ShowtimeBadge[];
  districtUrl: string;
}

export interface DistrictShowtimePollResult {
  movieSlug: string;
  targetDate: string;
  changed: boolean;
  payloadHash: string;
  source: "DISTRICT_LIVE" | "APIFY_DISTRICT" | "SIMULATED" | "NONE";
  venues: DistrictShowtimeVenue[];
}

const POSTER_GRADIENTS = [
  "from-violet-900/80 via-zinc-900 to-zinc-950",
  "from-emerald-900/80 via-zinc-900 to-zinc-950",
  "from-amber-900/80 via-stone-900 to-zinc-950",
  "from-sky-900/80 via-slate-900 to-zinc-950",
  "from-rose-900/80 via-zinc-900 to-zinc-950",
];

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
  if (val === "ja" || val.includes("japanese")) return "Japanese";
  return raw?.trim() || "Telugu";
}

function parseDateSafe(raw: string | undefined): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw.includes("T") ? raw : `${raw}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatReleaseShort(date: Date | null, language: string): string {
  if (!date || Number.isNaN(date.getTime())) {
    return language;
  }
  const formatted = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(date);
  return `${formatted} • ${language}`;
}

export function normalizeMovieTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\(\d{4}\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function findCachedMovieByTitle<T extends { districtSlug: string; title: string }>(
  movieTitle: string,
  cachedMovies: T[]
): T | null {
  const target = normalizeMovieTitle(movieTitle);
  if (!target) return null;

  const liveDistrictMovies = cachedMovies.filter(
    (m) =>
      !m.districtSlug.startsWith("custom-") &&
      !m.districtSlug.startsWith("tmdb-")
  );

  // 1. Exact normalized title match on live District movies first
  const exactLive = liveDistrictMovies.find(
    (m) => normalizeMovieTitle(m.title) === target
  );
  if (exactLive) return exactLive;

  // 2. Partial match if user typed a slightly shorter/longer title (min 4 chars)
  if (target.length >= 4) {
    const partialLive = liveDistrictMovies.find((m) => {
      const norm = normalizeMovieTitle(m.title);
      return norm.includes(target) || target.includes(norm);
    });
    if (partialLive) return partialLive;
  }

  return null;
}

function buildDistrictHeaders(): Record<string, string> {
  return {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept:
      "text/html,application/xhtml+xml,application/json,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-IN,en;q=0.9",
    "x-city": DISTRICT_CITY,
    Cookie: `city=${DISTRICT_CITY};`,
  };
}

/**
 * Recursively collects candidate movie objects embedded inside District's Next.js `__NEXT_DATA__` payload.
 */
function extractMoviesFromJsonTree(
  node: unknown,
  defaultStatus: MovieBookingStatus,
  collected: Map<string, DiscoveredDistrictMovie>
): void {
  if (!node || typeof node !== "object") return;

  if (Array.isArray(node)) {
    for (const item of node) {
      extractMoviesFromJsonTree(item, defaultStatus, collected);
    }
    return;
  }

  const record = node as Record<string, unknown>;
  const rawTitle =
    typeof record.title === "string"
      ? record.title
      : typeof record.name === "string"
        ? record.name
        : typeof record.movieName === "string"
          ? record.movieName
          : "";

  const rawSlug =
    typeof record.slug === "string"
      ? record.slug
      : typeof record.contentId === "string"
        ? record.contentId
        : typeof record.movieSlug === "string"
          ? record.movieSlug
          : "";

  const looksLikeMovie =
    rawTitle.length >= 2 &&
    rawSlug.length >= 2 &&
    (typeof record.language === "string" ||
      Array.isArray(record.languages) ||
      typeof record.posterUrl === "string" ||
      typeof record.poster === "string" ||
      typeof record.releaseDate === "string");

  if (looksLikeMovie) {
    const cleanSlug = rawSlug.replace(/^\/+movies\//, "").replace(/^\/+|\/+$/g, "");
    const rawLang =
      typeof record.language === "string"
        ? record.language
        : Array.isArray(record.languages) && typeof record.languages[0] === "string"
          ? record.languages[0]
          : "Telugu";
    const language = normalizeLanguage(rawLang);

    if (cleanSlug) {
      const posterUrl =
        typeof record.posterUrl === "string"
          ? record.posterUrl
          : typeof record.poster === "string"
            ? record.poster
            : typeof record.imageUrl === "string"
              ? record.imageUrl
              : null;

      const releaseDate = parseDateSafe(
        typeof record.releaseDate === "string" ? record.releaseDate : undefined
      );

      const statusText = String(
        record.bookingStatus || record.status || ""
      ).toUpperCase();
      const bookingStatus: MovieBookingStatus = statusText.includes("OPEN")
        ? "BOOKINGS_OPEN"
        : statusText.includes("SOON")
          ? "COMING_SOON"
          : defaultStatus;

      const idx = collected.size;
      collected.set(cleanSlug, {
        districtSlug: cleanSlug,
        districtUrl: `${DISTRICT_BASE_URL}/movies/${cleanSlug}?city=${encodeURIComponent(
          DISTRICT_CITY
        )}`,
        title: rawTitle.trim(),
        language,
        posterUrl,
        releaseDate,
        bookingStatus,
        releaseLabel: formatReleaseShort(releaseDate, language),
        posterGradient: POSTER_GRADIENTS[idx % POSTER_GRADIENTS.length],
      });
    }
  }

  for (const val of Object.values(record)) {
    if (val && typeof val === "object") {
      extractMoviesFromJsonTree(val, defaultStatus, collected);
    }
  }
}

/**
 * Mode A: Live Hyderabad Movie Catalog from District (`district.in`) across ALL languages
 * (Telugu, Tamil, Malayalam, Hindi, English, Kannada, and international releases).
 */
export async function fetchDistrictMovies(): Promise<DiscoveredDistrictMovie[]> {
  const collectedByMvId = new Map<string, DiscoveredDistrictMovie>();
  const endpoints: {
    url: string;
    defaultStatus: MovieBookingStatus;
    hintLanguage?: string;
  }[] = [
    {
      url: `${DISTRICT_BASE_URL}/movies/?city=${encodeURIComponent(DISTRICT_CITY)}`,
      defaultStatus: "BOOKINGS_OPEN",
    },
    {
      url: `${DISTRICT_BASE_URL}/movies/telugu-movies-tickets-in-${encodeURIComponent(
        DISTRICT_CITY
      )}`,
      defaultStatus: "BOOKINGS_OPEN",
      hintLanguage: "Telugu",
    },
    {
      url: `${DISTRICT_BASE_URL}/movies/tamil-movies-tickets-in-${encodeURIComponent(
        DISTRICT_CITY
      )}`,
      defaultStatus: "BOOKINGS_OPEN",
      hintLanguage: "Tamil",
    },
    {
      url: `${DISTRICT_BASE_URL}/movies/malayalam-movies-tickets-in-${encodeURIComponent(
        DISTRICT_CITY
      )}`,
      defaultStatus: "BOOKINGS_OPEN",
      hintLanguage: "Malayalam",
    },
    {
      url: `${DISTRICT_BASE_URL}/movies/hindi-movies-tickets-in-${encodeURIComponent(
        DISTRICT_CITY
      )}`,
      defaultStatus: "BOOKINGS_OPEN",
      hintLanguage: "Hindi",
    },
    {
      url: `${DISTRICT_BASE_URL}/movies/english-movies-tickets-in-${encodeURIComponent(
        DISTRICT_CITY
      )}`,
      defaultStatus: "BOOKINGS_OPEN",
      hintLanguage: "English",
    },
  ];

  await Promise.allSettled(
    endpoints.map(async (ep) => {
      try {
        const res = await fetch(ep.url, {
          headers: buildDistrictHeaders(),
          signal: AbortSignal.timeout(8000),
          cache: "no-store",
        });

        if (!res.ok) return;
        const html = await res.text();
        if (!html || html.length < 100) return;

        const $ = cheerio.load(html);

        // 1. Parse Next.js __NEXT_DATA__ SSR payload if present
        const nextDataRaw = $("#__NEXT_DATA__").html();
        if (nextDataRaw) {
          try {
            const parsedJson = JSON.parse(nextDataRaw) as unknown;
            extractMoviesFromJsonTree(parsedJson, ep.defaultStatus, collectedByMvId);
          } catch {
            // Ignore invalid __NEXT_DATA__ JSON
          }
        }

        // 2. Parse HTML movie cards (ignore plain text footer SEO links without card headings/posters)
        $("a[href*='/movies/']").each((idx, el) => {
          const href = $(el).attr("href") || "";
          const slugMatch = href.match(/\/movies\/([a-z0-9-]+)(?:\?|$)/i);
          if (!slugMatch) return;

          const rawSlug = slugMatch[1].toLowerCase();
          // Skip other cities' links on main page
          if (
            rawSlug.includes("-in-") &&
            !rawSlug.includes(`-in-${DISTRICT_CITY}-`)
          ) {
            return;
          }

          const hasCardElement =
            $(el).find("h2, h3, h4, h5").length > 0 ||
            $(el).find("img").length > 0;
          if (!hasCardElement) return;

          const title =
            $(el).find("h2, h3, h4, h5").first().text().trim() ||
            $(el).find("img").first().attr("alt")?.trim() ||
            "";
          if (!title || title.length < 2) return;

          // Skip classic re-releases with old year tags like "Desamuduru (2007)" or "Awaara (2010)"
          const oldYearMatch = title.match(/\((\d{4})\)\s*$/);
          if (oldYearMatch) {
            const yr = Number(oldYearMatch[1]);
            if (yr < new Date().getFullYear() - 1) return;
          }

          // Canonicalize slug across main page (-movie-tickets-mv123) and city-language pages (-movie-tickets-in-hyderabad-mv123)
          const canonicalSlug = rawSlug.replace(
            `-movie-tickets-in-${DISTRICT_CITY}-`,
            "-movie-tickets-"
          );
          const mvMatch = canonicalSlug.match(/(mv\d+)$/i);
          const dedupeKey = mvMatch ? mvMatch[1].toLowerCase() : canonicalSlug;

          const metaSpans = $(el)
            .find("span, p")
            .map((__, c) => $(c).text().trim())
            .get();
          const metaJoined = metaSpans.join(" | ");

          let language = ep.hintLanguage || "Telugu";
          const langPipeMatch = metaJoined.match(
            /\|\s*([A-Za-z]+)(?:\s+and\s+\d+\s+more)?/i
          );
          if (langPipeMatch) {
            const candidate = langPipeMatch[1];
            if (
              !/^(action|drama|comedy|thriller|romance|adventure|horror|sci-fi|fantasy|crime|animation)$/i.test(
                candidate
              )
            ) {
              language = normalizeLanguage(candidate);
            }
          } else if (/\bTelugu\b/i.test(metaJoined)) {
            language = "Telugu";
          } else if (/\bTamil\b/i.test(metaJoined)) {
            language = "Tamil";
          } else if (/\bMalayalam\b/i.test(metaJoined)) {
            language = "Malayalam";
          } else if (/\bHindi\b/i.test(metaJoined)) {
            language = "Hindi";
          } else if (/\bEnglish\b/i.test(metaJoined)) {
            language = "English";
          } else if (/\bKannada\b/i.test(metaJoined)) {
            language = "Kannada";
          }

          const hasBookNow = /\bbook now\b/i.test(metaJoined);
          const bookingStatus: MovieBookingStatus = hasBookNow
            ? "BOOKINGS_OPEN"
            : "COMING_SOON";

          const posterUrl = $(el).find("img").first().attr("src") || null;
          const existing = collectedByMvId.get(dedupeKey);

          if (!existing) {
            collectedByMvId.set(dedupeKey, {
              districtSlug: canonicalSlug,
              districtUrl: `${DISTRICT_BASE_URL}/movies/${canonicalSlug}?city=${encodeURIComponent(
                DISTRICT_CITY
              )}`,
              title,
              language,
              posterUrl,
              releaseDate: null,
              bookingStatus,
              releaseLabel:
                bookingStatus === "BOOKINGS_OPEN"
                  ? `Now Showing • ${language}`
                  : language,
              posterGradient: POSTER_GRADIENTS[idx % POSTER_GRADIENTS.length],
            });
          } else {
            // Upgrade poster or BOOKINGS_OPEN status if seen on another language page
            if (!existing.posterUrl && posterUrl) {
              existing.posterUrl = posterUrl;
            }
            if (bookingStatus === "BOOKINGS_OPEN") {
              existing.bookingStatus = "BOOKINGS_OPEN";
              existing.releaseLabel = `Now Showing • ${existing.language}`;
            }
          }
        });
      } catch {
        // Network error or timeout on endpoint
      }
    })
  );

  return Array.from(collectedByMvId.values());
}

/**
 * TMDB India Theatrical Backup (used only when district.in blocks datacenter IP or returns 0 movies).
 */
async function fetchTmdbIndiaBackup(
  now = new Date()
): Promise<DiscoveredDistrictMovie[]> {
  const tmdbKey = process.env.TMDB_API_KEY?.trim();
  if (!tmdbKey) {
    console.warn(
      "[fetchDistrictMovies] TMDB_API_KEY not set; TMDB India backup skipped."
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
    {
      region: "IN",
      with_release_type: "3",
      "primary_release_date.gte": gteDate,
      "primary_release_date.lte": lteDate,
      with_original_language: "te",
      sort_by: "popularity.desc",
      page: "1",
    },
    {
      region: "IN",
      with_release_type: "3",
      "primary_release_date.gte": gteDate,
      "primary_release_date.lte": lteDate,
      with_original_language: "te|hi|en|ta|ml|kn",
      sort_by: "popularity.desc",
      page: "1",
    },
  ];

  const collected = new Map<string, DiscoveredDistrictMovie>();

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

      if (!res.ok) continue;

      const data = (await res.json()) as { results?: TmdbMovieRaw[] };
      const results = data.results ?? [];

      results.forEach((m, idx) => {
        if (!m.id || !m.title) return;
        const districtSlug = `tmdb-${m.id}-${slugifyText(m.title)}`;
        if (collected.has(districtSlug)) return;

        const langCode = (m.original_language || "te").toLowerCase();
        const language = TMDB_LANG_MAP[langCode] || "Telugu";
        const releaseDate = parseDateSafe(m.release_date);
        const releaseIso = m.release_date || "";
        const bookingStatus: MovieBookingStatus =
          releaseIso && releaseIso <= todayIso ? "BOOKINGS_OPEN" : "COMING_SOON";

        collected.set(districtSlug, {
          districtSlug,
          districtUrl: DISTRICT_HYDERABAD_HOME_URL,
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
    } catch {
      // Ignore TMDB transient failures
    }
  }

  return Array.from(collected.values());
}

/**
 * Normalizes District cinema names (stripping format/tech suffixes) for accurate matching
 * against the 42-venue District Hyderabad directory.
 */
function normalizeCinemaName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(
      /\b(the|theatres|theatre|theater|cinemas|cinema|multiplex|mall|ac|a\/c|hyderabad|4k|2k|rgb|laser|dolby|atmos|dts|dtsx|70mm|35mm|4dx|pxl|vip|recliners|luxe|insignia|screen|led)\b/g,
      " "
    )
    .replace(/\s+/g, " ")
    .trim();
}

function matchKukatpallyTheatre(rawCinemaName: string): TheatreOption | null {
  const lower = rawCinemaName.toLowerCase();
  const normalized = normalizeCinemaName(rawCinemaName);

  // 1. Exact or normalized substring match against venue name
  const exactNameMatch = DISTRICT_THEATRES.find((t) => {
    const tNorm = normalizeCinemaName(t.name);
    return (
      lower === t.name.toLowerCase() ||
      (tNorm.length >= 4 && normalized.length >= 4 && (normalized.includes(tNorm) || tNorm.includes(normalized)))
    );
  });
  if (exactNameMatch) return exactNameMatch;

  // 2. Longest specific keyword match first (prevents generic area tags from shadowing exact venue names)
  let bestKeywordMatch: TheatreOption | null = null;
  let bestKeywordLen = 0;
  for (const t of DISTRICT_THEATRES) {
    for (const kw of t.keywords) {
      if (lower.includes(kw) && kw.length > bestKeywordLen) {
        bestKeywordLen = kw.length;
        bestKeywordMatch = t;
      }
    }
  }
  if (bestKeywordMatch) return bestKeywordMatch;

  // 3. Token overlap fuzzy match
  const rawTokens = normalized.split(" ").filter((tok) => tok.length >= 3);
  if (rawTokens.length === 0) return null;

  let bestMatch: TheatreOption | null = null;
  let bestScore = 0;

  for (const t of DISTRICT_THEATRES) {
    const targetNorm = normalizeCinemaName(`${t.name} ${t.area}`);
    const hits = rawTokens.filter((tok) => targetNorm.includes(tok)).length;
    const score = hits / rawTokens.length;
    if (hits >= 1 && score > bestScore && score >= 0.5) {
      bestScore = score;
      bestMatch = t;
    }
  }

  return bestMatch;
}

function extractShowtimesFromJsonTree(
  node: unknown,
  districtUrl: string,
  venuesMap: Map<string, DistrictShowtimeVenue>
): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) {
      extractShowtimesFromJsonTree(item, districtUrl, venuesMap);
    }
    return;
  }

  const record = node as Record<string, unknown>;
  const rawCinemaName =
    typeof record.cinemaName === "string"
      ? record.cinemaName
      : typeof record.venueName === "string"
        ? record.venueName
        : typeof record.theatreName === "string"
          ? record.theatreName
          : "";

  const showsArray = Array.isArray(record.shows)
    ? record.shows
    : Array.isArray(record.showtimes)
      ? record.showtimes
      : Array.isArray(record.sessions)
        ? record.sessions
        : null;

  if (rawCinemaName && showsArray && showsArray.length > 0) {
    const matched = matchKukatpallyTheatre(rawCinemaName);
    const theatreId = matched?.id || slugifyText(rawCinemaName);
    const theatreName = matched?.name || rawCinemaName.trim();

    const parsedShowtimes: ShowtimeBadge[] = [];
    for (const s of showsArray) {
      if (!s || typeof s !== "object") continue;
      const showRec = s as Record<string, unknown>;
      const rawTime = String(
        showRec.time || showRec.showTime || showRec.startTime || ""
      ).trim();
      const timeMatch = rawTime.match(/\d{1,2}:\d{2}\s*(AM|PM)?/i)?.[0];
      if (!timeMatch) continue;

      const format =
        typeof showRec.format === "string"
          ? showRec.format
          : typeof showRec.screenFormat === "string"
            ? showRec.screenFormat
            : matched?.formatTags[0];

      const availableSeats =
        typeof showRec.availableSeats === "number"
          ? showRec.availableSeats
          : typeof showRec.seatsAvailable === "number"
            ? showRec.seatsAvailable
            : undefined;

      parsedShowtimes.push({
        time: timeMatch.toUpperCase(),
        format,
        availableSeats,
      });
    }

    if (parsedShowtimes.length > 0) {
      venuesMap.set(theatreId, {
        theatreId,
        theatreName,
        showtimes: parsedShowtimes,
        districtUrl,
      });
    }
  }

  for (const val of Object.values(record)) {
    if (val && typeof val === "object") {
      extractShowtimesFromJsonTree(val, districtUrl, venuesMap);
    }
  }
}

async function fetchDistrictShowtimesViaApify(
  movieSlug: string,
  targetDate: string,
  districtUrl: string
): Promise<DistrictShowtimeVenue[]> {
  const token = process.env.APIFY_TOKEN?.trim();
  if (!token) return [];

  try {
    const actorEndpoint = `https://api.apify.com/v2/acts/yugenox~district-movie-showtimes/run-sync-get-dataset-items?token=${encodeURIComponent(
      token
    )}`;

    const res = await fetch(actorEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        city: DISTRICT_CITY,
        movie: movieSlug,
        movieUrl: districtUrl,
        date: targetDate,
      }),
      signal: AbortSignal.timeout(25000),
      cache: "no-store",
    });

    if (!res.ok) return [];
    const items = (await res.json()) as unknown;
    const venuesMap = new Map<string, DistrictShowtimeVenue>();
    extractShowtimesFromJsonTree(items, districtUrl, venuesMap);
    return Array.from(venuesMap.values());
  } catch {
    return [];
  }
}

function buildSimulatedDistrictVenues(
  movieSlug: string,
  targetDate: string,
  preferredTheatreIds?: string[]
): DistrictShowtimeVenue[] {
  const districtUrl = buildDistrictMovieUrl(movieSlug, targetDate);

  const targetList =
    preferredTheatreIds &&
    preferredTheatreIds.length > 0 &&
    !preferredTheatreIds.includes(ANY_THEATRE_ID) &&
    !preferredTheatreIds.includes("ANY")
      ? DISTRICT_THEATRES.filter((t) =>
          preferredTheatreIds.includes(t.id)
        )
      : DISTRICT_THEATRES.slice(0, 6);

  const selectedVenues =
    targetList.length > 0 ? targetList : DISTRICT_THEATRES.slice(0, 5);

  return selectedVenues.map((venue) => {
    const primaryFormat = venue.formatTags[0] || "DOLBY ATMOS";
    const secondaryFormat = venue.formatTags[1] || primaryFormat;
    return {
      theatreId: venue.id,
      theatreName: venue.name,
      showtimes: [
        { time: "07:15 AM", format: primaryFormat, availableSeats: 42 },
        { time: "11:00 AM", format: primaryFormat, availableSeats: 118 },
        { time: "02:45 PM", format: secondaryFormat, availableSeats: 86 },
        { time: "06:30 PM", format: primaryFormat, availableSeats: 24 },
      ],
      districtUrl,
    };
  });
}

export function buildDistrictMovieUrl(
  movieSlug: string,
  targetDate?: string
): string {
  if (movieSlug.startsWith("tmdb-") || movieSlug.startsWith("custom-")) {
    return DISTRICT_HYDERABAD_HOME_URL;
  }
  const base = `${DISTRICT_BASE_URL}/movies/${encodeURIComponent(
    movieSlug
  )}-movie-tickets-in-${encodeURIComponent(DISTRICT_CITY)}`;
  return targetDate ? `${base}?date=${encodeURIComponent(targetDate)}` : base;
}

function computeSha256(data: unknown): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(data))
    .digest("hex");
}

/**
 * Mode B: Showtime & Theatre Availability Checker exclusively on District (`district.in`).
 * Supports optional Apify fallback (`APIFY_TOKEN`) and caches normalized hashes in Redis (`district_hash:{movieSlug}:{targetDate}`).
 */
export async function fetchDistrictShowtimes(
  movieSlug: string,
  targetDate: string,
  options?: { forceSimulate?: boolean; preferredTheatreIds?: string[] }
): Promise<DistrictShowtimePollResult> {
  const simulateEnabled =
    options?.forceSimulate || process.env.SIMULATE_OPEN === "true";

  const districtUrl = buildDistrictMovieUrl(movieSlug, targetDate);
  let venues: DistrictShowtimeVenue[] = [];
  let source: DistrictShowtimePollResult["source"] = "NONE";

  if (simulateEnabled) {
    venues = buildSimulatedDistrictVenues(
      movieSlug,
      targetDate,
      options?.preferredTheatreIds
    );
    source = "SIMULATED";
  } else {
    const candidateUrls = [
      `${DISTRICT_BASE_URL}/movies/${encodeURIComponent(
        movieSlug
      )}-movie-tickets-in-${encodeURIComponent(DISTRICT_CITY)}?date=${encodeURIComponent(
        targetDate
      )}`,
      `${DISTRICT_BASE_URL}/movies/${encodeURIComponent(
        movieSlug
      )}?city=${encodeURIComponent(DISTRICT_CITY)}&date=${encodeURIComponent(
        targetDate
      )}`,
    ];

    const venuesMap = new Map<string, DistrictShowtimeVenue>();

    for (const url of candidateUrls) {
      try {
        const res = await fetch(url, {
          headers: buildDistrictHeaders(),
          signal: AbortSignal.timeout(8000),
          cache: "no-store",
        });
        if (!res.ok) continue;

        const html = await res.text();
        if (!html || html.length < 100) continue;

        const $ = cheerio.load(html);

        const nextDataRaw = $("#__NEXT_DATA__").html();
        if (nextDataRaw) {
          try {
            const parsed = JSON.parse(nextDataRaw) as unknown;
            extractShowtimesFromJsonTree(parsed, url, venuesMap);
          } catch {
            // Ignore malformed SSR JSON
          }
        }

        // DOM fallback for cinema blocks
        $("[data-cinema-name], .cinema-row, .theatre-card").each((_, el) => {
          const rawCinemaName =
            $(el).attr("data-cinema-name") ||
            $(el).find("h3, h4, .cinema-name").first().text().trim();
          if (!rawCinemaName) return;

          const matched = matchKukatpallyTheatre(rawCinemaName);
          const theatreId = matched?.id || slugifyText(rawCinemaName);
          const theatreName = matched?.name || rawCinemaName;

          const times: ShowtimeBadge[] = [];
          $(el)
            .find("button, a, [data-showtime]")
            .each((__, timeEl) => {
              const text = $(timeEl).text().replace(/\s+/g, " ").trim();
              const match = text.match(/\d{1,2}:\d{2}\s*(AM|PM)/i)?.[0];
              if (match) {
                times.push({
                  time: match.toUpperCase(),
                  format:
                    $(timeEl).attr("data-format") || matched?.formatTags[0],
                });
              }
            });

          if (times.length > 0) {
            venuesMap.set(theatreId, {
              theatreId,
              theatreName,
              showtimes: times,
              districtUrl: url,
            });
          }
        });

        if (venuesMap.size > 0) {
          venues = Array.from(venuesMap.values());
          source = "DISTRICT_LIVE";
          break;
        }
      } catch {
        // Blocked or timed out
      }
    }

    // Optional Apify District Adapter if direct fetch failed/blocked
    if (venues.length === 0 && process.env.APIFY_TOKEN?.trim()) {
      const apifyVenues = await fetchDistrictShowtimesViaApify(
        movieSlug,
        targetDate,
        districtUrl
      );
      if (apifyVenues.length > 0) {
        venues = apifyVenues;
        source = "APIFY_DISTRICT";
      }
    }
  }

  const payloadHash = computeSha256(venues);
  let changed = venues.length > 0;

  if (redis) {
    const hashKey = getDistrictHashKey(movieSlug, targetDate);
    const previousHash = await redis.get<string>(hashKey);
    changed = previousHash !== payloadHash && venues.length > 0;
    if (previousHash !== payloadHash) {
      await redis.set(hashKey, payloadHash, { ex: 86400 });
    }
  }

  if (venues.length > 0) {
    await upsertDiscoveredTheatres(venues);
  }

  return {
    movieSlug,
    targetDate,
    changed,
    payloadHash,
    source,
    venues,
  };
}

/**
 * Upserts newly discovered District venues into the Theatre table so the
 * theatre catalog stays up to date automatically.
 */
async function upsertDiscoveredTheatres(
  venues: DistrictVenueShowtimes[]
): Promise<void> {
  try {
    for (const venue of venues) {
      if (!venue.theatreId || !venue.theatreName) continue;
      await prisma.theatre.upsert({
        where: { slug: venue.theatreId },
        create: {
          slug: venue.theatreId,
          name: venue.theatreName,
          area: "Hyderabad",
          locality: "hyderabad",
          localityLabel: "Hyderabad",
          venueType: "multiplex",
          formatTags: [],
          keywords: [venue.theatreName.toLowerCase()],
        },
        update: {
          name: venue.theatreName,
        },
      });
    }
  } catch (err) {
    console.error("upsertDiscoveredTheatres failed:", err);
  }
}

/**
 * Matches a user's selected theatreIds (single, multiple, or ANY_THEATRE)
 * against District venues returned in Mode B.
 */
export function findMatchingVenueForAlert(
  alertTheatreIds: string[],
  venues: DistrictShowtimeVenue[]
): DistrictShowtimeVenue | null {
  if (venues.length === 0) return null;
  if (
    alertTheatreIds.length === 0 ||
    alertTheatreIds.includes(ANY_THEATRE_ID) ||
    alertTheatreIds.includes("ANY")
  ) {
    return venues[0];
  }
  return venues.find((v) => alertTheatreIds.includes(v.theatreId)) ?? null;
}

async function purgeStaleCachedMovies(now: Date): Promise<number> {
  const cutoff = getStaleCutoffDate(now);
  const deletedStale = await prisma.cachedMovie.deleteMany({
    where: {
      AND: [
        { releaseDate: { lt: cutoff } },
        { bookingStatus: { not: "BOOKINGS_OPEN" } },
      ],
    },
  });
  return deletedStale.count;
}

export async function flushDistrictMovieCaches(): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(HYD_MOVIES_RANKED_KEY, HYD_MOVIES_LAST_SYNC_KEY);
  } catch {
    // Non-fatal cache flush error
  }
}

export async function invalidateDistrictMoviesCache(): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(HYD_MOVIES_RANKED_KEY);
  } catch {
    // Non-fatal cache invalidation error
  }
}

/**
 * Syncs live Hyderabad movies exclusively via District (`district.in`)
 * with TMDB India theatrical backup if District blocks datacenter IPs.
 */
export async function syncDistrictMovies(options?: {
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
  let discovered = await fetchDistrictMovies();

  if (discovered.length > 0) {
    source = "DISTRICT_LIVE";
  } else {
    const tmdbBackup = await fetchTmdbIndiaBackup(now);
    if (tmdbBackup.length > 0) {
      discovered = tmdbBackup;
      source = "TMDB_INDIA_FALLBACK";
    }
  }

  console.info(
    `[syncDistrictMovies] city=${DISTRICT_CITY} source=${source} discovered=${discovered.length}`
  );

  const purgedCount = await purgeStaleCachedMovies(now);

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
      where: { districtSlug: item.districtSlug },
    });

    const activeAlertCount = demandByMovie.get(item.districtSlug) ?? 0;

    if (!existing) {
      await prisma.cachedMovie.create({
        data: {
          districtSlug: item.districtSlug,
          districtUrl: item.districtUrl,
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
        where: { districtSlug: item.districtSlug },
        data: {
          districtUrl: item.districtUrl,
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
