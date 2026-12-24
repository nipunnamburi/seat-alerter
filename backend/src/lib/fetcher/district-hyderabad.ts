import { BENGALURU_DISTRICT_THEATRES } from "@/shared/data/bengaluru-theatres";
import crypto from "crypto";
import * as cheerio from "cheerio";
import type { MovieBookingStatus } from "@prisma/client";
import {
  ANY_THEATRE_ID,
  DISTRICT_THEATRES,
} from "@/shared/data/district-theatres";
import type { ShowtimeBadge } from "@/backend/emails/TicketsOpenedEmail";
import { getCityConfig, type CityCode } from "@/shared/lib/cities";
import {
  ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED,
  getThirdWeekendExpiryIST,
} from "@/shared/lib/movie-expiry";
import { runDistrictMovieExpirySweep } from "@/backend/lib/movie-expiry-sweep";
import {
  getStaleCutoffDate,
  isWithin48Hours,
  rankAndSerializeMovies,
} from "@/backend/lib/movies/rank-movies";
import { prisma } from "@/backend/lib/prisma";
import { getDistrictHashKey, redis } from "@/backend/lib/redis";
import { isScraperApiPaused, isScraperApiUrl } from "@/backend/lib/scraper-api";
import type { MovieDataSource, MovieOption, TheatreOption } from "@/shared/types/alert";

export const HYD_MOVIES_RANKED_KEY = "hyd_movies_ranked";
export const HYD_MOVIES_LAST_SYNC_KEY = "hyd_movies_last_sync";
const RANKED_CACHE_TTL_SECONDS = 300; // 5 minutes (direct)
const SYNC_THROTTLE_TTL_SECONDS = 300; // 5 minutes (direct)
const PROXIED_RANKED_CACHE_TTL_SECONDS = 3600; // 1 hour when using proxy
const PROXIED_SYNC_THROTTLE_TTL_SECONDS = 7200; // 2 hours when using proxy (saves quota)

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
  bn: "Bengali",
  mr: "Marathi",
  pa: "Punjabi",
  gu: "Gujarati",
  ko: "Korean",
  or: "Odia",
  as: "Assamese",
};

const RELEVANT_HYD_LANGUAGES = new Set([
  "Telugu",
  "Hindi",
  "English",
  "Tamil",
  "Malayalam",
  "Kannada",
]);

const UPCOMING_WINDOW_DAYS = 90;
const FALLBACK_SYNC_THROTTLE_TTL_SECONDS = 60;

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

export function encodeMovieSlugWithLanguage(
  baseSlug: string,
  language: string
): string {
  const { baseSlug: cleanBase } = splitMovieSlug(baseSlug);
  const langSlug = slugifyText(language);
  if (!langSlug || langSlug === "custom") return cleanBase;
  return `${cleanBase}::${langSlug}`;
}

export function splitMovieSlug(movieSlug: string): {
  baseSlug: string;
  targetLanguage: string | null;
} {
  const sepIdx = movieSlug.indexOf("::");
  if (sepIdx === -1) {
    return { baseSlug: movieSlug, targetLanguage: null };
  }
  const baseSlug = movieSlug.slice(0, sepIdx);
  const langRaw = movieSlug.slice(sepIdx + 2).trim();
  return {
    baseSlug,
    targetLanguage: langRaw ? normalizeLanguage(langRaw) : null,
  };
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
  if (val === "bn" || val.includes("bengali")) return "Bengali";
  if (val === "mr" || val.includes("marathi")) return "Marathi";
  if (val === "pa" || val.includes("punjabi")) return "Punjabi";
  if (val === "gu" || val.includes("gujarati")) return "Gujarati";
  if (val === "ko" || val.includes("korean")) return "Korean";
  if (val === "or" || val.includes("odia") || val.includes("oriya")) return "Odia";
  if (val === "as" || val.includes("assamese")) return "Assamese";
  return raw?.trim() || "Telugu";
}

function parseDateSafe(raw: unknown): Date | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const parsed = new Date(ms);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{9,13}$/.test(trimmed)) {
    const num = Number(trimmed);
    const ms = trimmed.length <= 10 ? num * 1000 : num;
    const parsed = new Date(ms);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(trimmed.includes("T") ? trimmed : `${trimmed}T00:00:00.000Z`);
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
    .replace(
      /\((telugu|hindi|english|tamil|malayalam|kannada|japanese)\)/gi,
      " "
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function extractLanguageHintFromTitle(title: string): string | null {
  const match = title.match(
    /\b(telugu|hindi|english|tamil|malayalam|kannada|japanese)\b/i
  );
  return match ? normalizeLanguage(match[1]) : null;
}

export function findCachedMovieByTitle<
  T extends { districtSlug: string; title: string; language?: string }
>(movieTitle: string, cachedMovies: T[]): T | null {
  const target = normalizeMovieTitle(movieTitle);
  if (!target) return null;

  const hintedLang = extractLanguageHintFromTitle(movieTitle);
  const liveDistrictMovies = cachedMovies.filter(
    (m) =>
      !m.districtSlug.startsWith("custom-") &&
      !m.districtSlug.startsWith("tmdb-")
  );

  const pickBestLangMatch = (candidates: T[]): T | null => {
    if (candidates.length === 0) return null;
    if (hintedLang) {
      const langMatch = candidates.find(
        (m) =>
          (m.language || splitMovieSlug(m.districtSlug).targetLanguage || "")
            .toLowerCase() === hintedLang.toLowerCase()
      );
      if (langMatch) return langMatch;
    }
    const telugu = candidates.find(
      (m) =>
        (m.language || splitMovieSlug(m.districtSlug).targetLanguage || "")
          .toLowerCase() === "telugu"
    );
    return telugu ?? candidates[0];
  };

  // 1. Exact normalized title match on live District movies first
  const exactMatches = liveDistrictMovies.filter(
    (m) => normalizeMovieTitle(m.title) === target
  );
  if (exactMatches.length > 0) return pickBestLangMatch(exactMatches);

  // 2. Partial match if user typed a slightly shorter/longer title (min 4 chars)
  if (target.length >= 4) {
    const partialMatches = liveDistrictMovies.filter((m) => {
      const norm = normalizeMovieTitle(m.title);
      return norm.includes(target) || target.includes(norm);
    });
    if (partialMatches.length > 0) return pickBestLangMatch(partialMatches);
  }

  return null;
}

function buildDistrictHeaders(
  citySlug: string = DISTRICT_CITY
): Record<string, string> {
  return {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept:
      "text/html,application/xhtml+xml,application/json,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-IN,en;q=0.9",
    Referer: `${DISTRICT_BASE_URL}/`,
    "Cache-Control": "no-cache",
    "x-city": citySlug,
    Cookie: `city=${citySlug};`,
  };
}

let cachedProxyDispatcherUrl: string | null = null;
let cachedProxyDispatcher: unknown = null;

function getActiveDistrictProxyConfig(): {
  proxyUrl: string | undefined;
  scraperApiKey: string | undefined;
} {
  const paused = isScraperApiPaused();
  const rawProxyUrl = process.env.DISTRICT_PROXY_URL?.trim();
  const proxyUrl =
    paused && isScraperApiUrl(rawProxyUrl) ? undefined : rawProxyUrl;
  const scraperApiKey = paused
    ? undefined
    : process.env.SCRAPER_API_KEY?.trim();

  return { proxyUrl, scraperApiKey };
}

function hasDistrictProxyConfigured(): boolean {
  const { proxyUrl, scraperApiKey } = getActiveDistrictProxyConfig();
  return Boolean(proxyUrl || scraperApiKey);
}

/**
 * Fetches a District page directly, via a scraping/template proxy (`DISTRICT_PROXY_URL` / `SCRAPER_API_KEY`),
 * or via an HTTP/HTTPS forward proxy (`http://user:pass@host:port`) using undici's ProxyAgent.
 */
async function fetchDistrictPage(
  url: string,
  citySlug: string = DISTRICT_CITY
): Promise<Response> {
  const { proxyUrl, scraperApiKey } = getActiveDistrictProxyConfig();

  if (proxyUrl) {
    if (proxyUrl.includes("{url}")) {
      const target = proxyUrl.replace(/\{url\}/g, encodeURIComponent(url));
      return fetch(target, {
        signal: AbortSignal.timeout(20000),
        cache: "no-store",
      });
    }

    if (proxyUrl.includes("?") || proxyUrl.endsWith("=")) {
      const target = `${proxyUrl}${encodeURIComponent(url)}`;
      return fetch(target, {
        signal: AbortSignal.timeout(20000),
        cache: "no-store",
      });
    }

    // Standard forward HTTP/HTTPS proxy URL (e.g. http://user:pass@host:port)
    const { ProxyAgent, fetch: undiciFetch } = await import("undici");
    if (cachedProxyDispatcherUrl !== proxyUrl || !cachedProxyDispatcher) {
      cachedProxyDispatcher = new ProxyAgent(proxyUrl);
      cachedProxyDispatcherUrl = proxyUrl;
    }

    const res = await undiciFetch(url, {
      dispatcher: cachedProxyDispatcher as InstanceType<typeof ProxyAgent>,
      headers: buildDistrictHeaders(citySlug),
      signal: AbortSignal.timeout(20000),
    });
    return res as unknown as Response;
  }

  if (scraperApiKey) {
    const target = `https://api.scraperapi.com?api_key=${encodeURIComponent(
      scraperApiKey
    )}&country_code=in&url=${encodeURIComponent(url)}`;
    return fetch(target, {
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
  }

  const directFetch = async () =>
    fetch(url, {
      headers: buildDistrictHeaders(citySlug),
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
    });

  try {
    const res = await directFetch();
    if (res.status >= 500) {
      await new Promise((r) => setTimeout(r, 400));
      return directFetch();
    }
    return res;
  } catch (err) {
    // One fast retry on transient timeout/network blip
    console.warn(
      `[fetchDistrictPage] retry after direct error url=${url}:`,
      err instanceof Error ? err.message : String(err)
    );
    await new Promise((r) => setTimeout(r, 400));
    return directFetch();
  }
}

interface DiscoveredMovieGroup {
  canonicalSlug: string;
  title: string;
  posterUrl: string | null;
  releaseDate: Date | null;
  hasBookNow: boolean;
  languages: Set<string>;
  variantLanguages: Set<string>;
  htmlOpenLanguages: Set<string>;
  posterGradient: string;
}

function canonicalizeDistrictMovieSlug(rawSlugOrUrl: string): string {
  const pathPart = rawSlugOrUrl
    .replace(/^https?:\/\/[^/]+/i, "")
    .replace(/\?.*$/, "")
    .replace(/^\/+movies\//i, "")
    .replace(/^\/+|\/+$/g, "")
    .toLowerCase();

  return pathPart.replace(
    `-movie-tickets-in-${DISTRICT_CITY}-`,
    "-movie-tickets-"
  );
}

function isClassicReReleaseTitle(title: string): boolean {
  const oldYearMatch = title.match(/\((\d{4})\)\s*$/);
  if (!oldYearMatch) return false;
  const yr = Number(oldYearMatch[1]);
  return yr < new Date().getFullYear() - 1;
}

function getMovieDedupeKey(canonicalSlug: string): string {
  const mvMatch = canonicalSlug.match(/(mv\d+)$/i);
  return mvMatch ? mvMatch[1].toLowerCase() : canonicalSlug;
}

function upsertMovieGroup(
  groups: Map<string, DiscoveredMovieGroup>,
  params: {
    canonicalSlug: string;
    title: string;
    posterUrl: string | null;
    releaseDate: Date | null;
    hasBookNow?: boolean;
    languages: string[];
    variantLanguages?: string[];
    htmlOpenLanguages?: string[];
    gradientIndex: number;
  }
): void {
  const dedupeKey = getMovieDedupeKey(params.canonicalSlug);
  let group = groups.get(dedupeKey);
  if (!group) {
    group = {
      canonicalSlug: params.canonicalSlug,
      title: params.title,
      posterUrl: params.posterUrl,
      releaseDate: params.releaseDate,
      hasBookNow: Boolean(params.hasBookNow),
      languages: new Set<string>(),
      variantLanguages: new Set<string>(),
      htmlOpenLanguages: new Set<string>(),
      posterGradient:
        POSTER_GRADIENTS[params.gradientIndex % POSTER_GRADIENTS.length],
    };
    groups.set(dedupeKey, group);
  } else {
    if (!group.posterUrl && params.posterUrl) {
      group.posterUrl = params.posterUrl;
    }
    if (!group.releaseDate && params.releaseDate) {
      group.releaseDate = params.releaseDate;
    }
    if (params.hasBookNow) {
      group.hasBookNow = true;
    }
  }

  for (const lang of params.languages) {
    if (lang) group.languages.add(normalizeLanguage(lang));
  }
  for (const lang of params.variantLanguages ?? []) {
    if (lang) {
      const norm = normalizeLanguage(lang);
      group.variantLanguages.add(norm);
      group.languages.add(norm);
    }
  }
  for (const lang of params.htmlOpenLanguages ?? []) {
    if (lang) {
      const norm = normalizeLanguage(lang);
      group.htmlOpenLanguages.add(norm);
      group.languages.add(norm);
    }
  }
}

/**
 * Extracts `MovieData` JSON objects from Next.js App Router RSC chunks
 * (`self.__next_f.push([1, "..."])`) used on District's `/movies/?city=...` page.
 */
function extractMovieDataObjectsFromNextF(html: string): unknown[] {
  const results: unknown[] = [];
  const marker = '"MovieData":{';

  for (const match of html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g)) {
    let decoded: string;
    try {
      decoded = JSON.parse(`"${match[1]}"`) as string;
    } catch {
      continue;
    }
    if (!decoded.includes(marker)) continue;

    let searchIdx = 0;
    while (searchIdx < decoded.length) {
      const markerIdx = decoded.indexOf(marker, searchIdx);
      if (markerIdx === -1) break;
      const objStart = markerIdx + marker.length - 1; // points to '{'

      let depth = 0;
      let inString = false;
      let escaped = false;
      let objEnd = -1;

      for (let i = objStart; i < decoded.length; i++) {
        const ch = decoded[i];
        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (ch === "\\") {
            escaped = true;
          } else if (ch === '"') {
            inString = false;
          }
          continue;
        }
        if (ch === '"') {
          inString = true;
        } else if (ch === "{") {
          depth += 1;
        } else if (ch === "}") {
          depth -= 1;
          if (depth === 0) {
            objEnd = i + 1;
            break;
          }
        }
      }

      if (objEnd === -1) break;
      const rawObj = decoded.slice(objStart, objEnd);
      try {
        results.push(JSON.parse(rawObj) as unknown);
      } catch {
        // Ignore malformed fragment
      }
      searchIdx = objEnd;
    }
  }

  return results;
}

/**
 * Recursively collects candidate movie objects embedded inside District's Next.js
 * `__NEXT_DATA__` or App Router RSC `MovieData` payloads.
 */
function extractMoviesFromJsonTree(
  node: unknown,
  groups: Map<string, DiscoveredMovieGroup>,
  options?: { upcomingOnly?: boolean; maxUpcomingMs?: number }
): void {
  if (!node || typeof node !== "object") return;

  if (Array.isArray(node)) {
    for (const item of node) {
      extractMoviesFromJsonTree(item, groups, options);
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

  const rawWebOrSlug =
    typeof record.web_url === "string" && record.web_url.includes("/movies/")
      ? record.web_url
      : typeof record.slug === "string"
        ? record.slug
        : typeof record.contentId === "string"
          ? record.contentId
          : typeof record.movieSlug === "string"
            ? record.movieSlug
            : typeof record.movie_id === "string" && rawTitle
              ? `${slugifyText(rawTitle)}-movie-tickets-mv${record.movie_id}`
              : "";

  const looksLikeDistrictMovie =
    rawTitle.trim().length >= 2 &&
    rawWebOrSlug.length >= 2 &&
    (Array.isArray(record.languages) ||
      Array.isArray(record.movie_variants) ||
      typeof record.language === "string" ||
      typeof record.primary_language === "string" ||
      typeof record.image === "string" ||
      typeof record.posterUrl === "string" ||
      typeof record.poster === "string" ||
      record.release_date !== undefined ||
      record.releaseDate !== undefined);

  if (looksLikeDistrictMovie && !isClassicReReleaseTitle(rawTitle.trim())) {
    const canonicalSlug = canonicalizeDistrictMovieSlug(rawWebOrSlug);
    if (canonicalSlug && !canonicalSlug.endsWith("-movies-tickets")) {
      const languages = new Set<string>();
      if (Array.isArray(record.languages)) {
        for (const l of record.languages) {
          if (typeof l === "string" && l.trim() && l.trim().toLowerCase() !== "all") {
            languages.add(normalizeLanguage(l));
          }
        }
      }
      if (typeof record.primary_language === "string" && record.primary_language.trim()) {
        languages.add(normalizeLanguage(record.primary_language));
      }
      if (typeof record.language === "string" && record.language.trim() && record.language.trim().toLowerCase() !== "all") {
        languages.add(normalizeLanguage(record.language));
      }

      const variantLanguages: string[] = [];
      if (Array.isArray(record.movie_variants)) {
        for (const variant of record.movie_variants) {
          if (
            variant &&
            typeof variant === "object" &&
            typeof (variant as Record<string, unknown>).language === "string"
          ) {
            variantLanguages.push(
              normalizeLanguage(
                (variant as Record<string, unknown>).language as string
              )
            );
          }
        }
      }

      const releaseDate =
        parseDateSafe(record.release_date) ?? parseDateSafe(record.releaseDate);

      // For the upcoming-only catalog page, keep only relevant Hyderabad languages within the horizon
      if (options?.upcomingOnly) {
        if (
          options.maxUpcomingMs &&
          releaseDate &&
          releaseDate.getTime() > options.maxUpcomingMs
        ) {
          return;
        }
        const combinedLangs = new Set([...languages, ...variantLanguages]);
        const filteredLangs = Array.from(combinedLangs).filter((l) =>
          RELEVANT_HYD_LANGUAGES.has(l)
        );
        if (filteredLangs.length === 0) {
          return;
        }
        languages.clear();
        for (const l of filteredLangs) languages.add(l);
        const filteredVariants = variantLanguages.filter((l) =>
          RELEVANT_HYD_LANGUAGES.has(l)
        );
        variantLanguages.length = 0;
        variantLanguages.push(...filteredVariants);
      }

      const posterUrl =
        typeof record.image === "string"
          ? record.image
          : typeof record.posterUrl === "string"
            ? record.posterUrl
            : typeof record.poster === "string"
              ? record.poster
              : typeof record.imageUrl === "string"
                ? record.imageUrl
                : null;

      const statusText = String(
        record.bookingStatus || record.status || ""
      ).toUpperCase();

      upsertMovieGroup(groups, {
        canonicalSlug,
        title: rawTitle.trim(),
        posterUrl,
        releaseDate,
        hasBookNow: options?.upcomingOnly ? false : statusText.includes("OPEN"),
        languages: Array.from(languages),
        variantLanguages,
        gradientIndex: groups.size,
      });
    }
  }

  for (const val of Object.values(record)) {
    if (val && typeof val === "object") {
      extractMoviesFromJsonTree(val, groups, options);
    }
  }
}

/**
 * Mode A: Live Hyderabad Movie Catalog from District (`district.in`) across ALL languages
 * (Telugu, Tamil, Malayalam, Hindi, English, Kannada, and international releases).
 * Multi-language movies are expanded into separate language-scoped entries so users
 * can set independent alerts per language.
 */
export async function fetchDistrictMovies(): Promise<DiscoveredDistrictMovie[]> {
  const groups = new Map<string, DiscoveredMovieGroup>();
  const now = new Date();
  const maxUpcomingMs =
    now.getTime() + UPCOMING_WINDOW_DAYS * 24 * 60 * 60 * 1000;

  // Note: malayalam-movies-tickets-in-hyderabad and kannada-movies-tickets-in-hyderabad return 404.
  // Malayalam & Kannada releases are captured via /movies/?city=hyderabad and upcoming-movies-in-hyderabad.
  const endpoints: {
    url: string;
    hintLanguage?: string;
    upcomingOnly?: boolean;
  }[] = [
    {
      url: `${DISTRICT_BASE_URL}/movies/?city=${encodeURIComponent(DISTRICT_CITY)}`,
    },
    {
      url: `${DISTRICT_BASE_URL}/movies/upcoming-movies-in-${encodeURIComponent(
        DISTRICT_CITY
      )}`,
      upcomingOnly: true,
    },
    {
      url: `${DISTRICT_BASE_URL}/movies/telugu-movies-tickets-in-${encodeURIComponent(
        DISTRICT_CITY
      )}`,
      hintLanguage: "Telugu",
    },
    {
      url: `${DISTRICT_BASE_URL}/movies/tamil-movies-tickets-in-${encodeURIComponent(
        DISTRICT_CITY
      )}`,
      hintLanguage: "Tamil",
    },
    {
      url: `${DISTRICT_BASE_URL}/movies/hindi-movies-tickets-in-${encodeURIComponent(
        DISTRICT_CITY
      )}`,
      hintLanguage: "Hindi",
    },
    {
      url: `${DISTRICT_BASE_URL}/movies/english-movies-tickets-in-${encodeURIComponent(
        DISTRICT_CITY
      )}`,
      hintLanguage: "English",
    },
  ];

  await Promise.allSettled(
    endpoints.map(async (ep) => {
      const shortPath = ep.url.replace(DISTRICT_BASE_URL, "");
      try {
        const res = await fetchDistrictPage(ep.url);

        if (!res.ok) {
          console.warn(
            `[fetchDistrictMovies] ${shortPath} HTTP ${res.status}`
          );
          return;
        }
        const html = await res.text();
        if (!html || html.length < 100) {
          console.warn(
            `[fetchDistrictMovies] ${shortPath} empty body (${html?.length ?? 0} bytes)`
          );
          return;
        }

        const $ = cheerio.load(html);
        const beforeCount = groups.size;

        // 1a. Parse Next.js __NEXT_DATA__ SSR payload (language pages & upcoming page)
        const nextDataRaw = $("#__NEXT_DATA__").html();
        if (nextDataRaw) {
          try {
            const parsedJson = JSON.parse(nextDataRaw) as unknown;
            extractMoviesFromJsonTree(parsedJson, groups, {
              upcomingOnly: ep.upcomingOnly,
              maxUpcomingMs,
            });
          } catch {
            // Ignore invalid __NEXT_DATA__ JSON
          }
        } else {
          // 1b. Parse Next.js App Router RSC payload (`self.__next_f.push`) used on `/movies/?city=...`
          const rscMovieObjects = extractMovieDataObjectsFromNextF(html);
          for (const obj of rscMovieObjects) {
            extractMoviesFromJsonTree(obj, groups, {
              upcomingOnly: ep.upcomingOnly,
              maxUpcomingMs,
            });
          }
        }

        // 2. Parse HTML movie cards on non-upcoming pages (captures Book Now status & any cards without JSON)
        if (!ep.upcomingOnly) {
          $("a[href*='/movies/']").each((idx, el) => {
            const href = $(el).attr("href") || "";
            const slugMatch = href.match(/\/movies\/([a-z0-9-]+)(?:\?|$)/i);
            if (!slugMatch) return;

            const rawSlug = slugMatch[1].toLowerCase();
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
            if (isClassicReReleaseTitle(title)) return;

            const canonicalSlug = canonicalizeDistrictMovieSlug(rawSlug);
            const metaSpans = $(el)
              .find("span, p")
              .map((__, c) => $(c).text().trim())
              .get();
            const metaJoined = metaSpans.join(" | ");

            let cardLanguage: string | null = null;
            const langPipeMatch = metaJoined.match(
              /\|\s*([A-Za-z]+)(?:\s+(?:and|\+)\s+\d+\s+more)?/i
            );
            if (langPipeMatch) {
              const candidate = langPipeMatch[1];
              if (
                /^(telugu|hindi|english|tamil|malayalam|kannada|japanese|bengali|marathi|punjabi|gujarati|korean|odia|assamese)$/i.test(
                  candidate
                )
              ) {
                cardLanguage = normalizeLanguage(candidate);
              }
            }
            if (!cardLanguage) {
              if (/\bTelugu\b/i.test(metaJoined)) cardLanguage = "Telugu";
              else if (/\bTamil\b/i.test(metaJoined)) cardLanguage = "Tamil";
              else if (/\bMalayalam\b/i.test(metaJoined)) cardLanguage = "Malayalam";
              else if (/\bHindi\b/i.test(metaJoined)) cardLanguage = "Hindi";
              else if (/\bEnglish\b/i.test(metaJoined)) cardLanguage = "English";
              else if (/\bKannada\b/i.test(metaJoined)) cardLanguage = "Kannada";
              else if (/\bBengali\b/i.test(metaJoined)) cardLanguage = "Bengali";
              else if (/\bMarathi\b/i.test(metaJoined)) cardLanguage = "Marathi";
              else if (/\bPunjabi\b/i.test(metaJoined)) cardLanguage = "Punjabi";
              else if (/\bGujarati\b/i.test(metaJoined)) cardLanguage = "Gujarati";
              else if (/\bKorean\b/i.test(metaJoined)) cardLanguage = "Korean";
              else if (/\bOdia\b/i.test(metaJoined)) cardLanguage = "Odia";
              else if (/\bAssamese\b/i.test(metaJoined)) cardLanguage = "Assamese";
              else if (ep.hintLanguage) cardLanguage = ep.hintLanguage;
            }

            const hasBookNow = /\bbook now\b/i.test(metaJoined);
            const posterUrl = $(el).find("img").first().attr("src") || null;

            upsertMovieGroup(groups, {
              canonicalSlug,
              title,
              posterUrl,
              releaseDate: null,
              hasBookNow,
              languages: cardLanguage ? [cardLanguage] : [],
              htmlOpenLanguages:
                hasBookNow && cardLanguage ? [cardLanguage] : [],
              gradientIndex: idx,
            });
          });
        }

        console.info(
          `[fetchDistrictMovies] ${shortPath} HTTP ${res.status} bytes=${html.length} mode=${nextDataRaw ? "NEXT_DATA" : "RSC"} added=${groups.size - beforeCount}`
        );
      } catch (err) {
        console.warn(
          `[fetchDistrictMovies] ${shortPath} failed:`,
          err instanceof Error ? err.message : String(err)
        );
      }
    })
  );

  const staleCutoffMs = getStaleCutoffDate(now).getTime();
  const expanded: DiscoveredDistrictMovie[] = [];

  for (const group of groups.values()) {
    // Skip stale catalog entries unless bookings are currently open
    if (
      !group.hasBookNow &&
      group.releaseDate &&
      group.releaseDate.getTime() < staleCutoffMs
    ) {
      continue;
    }

    // Also skip movies whose 3rd theatrical weekend has already ended
    if (
      group.releaseDate &&
      group.releaseDate.getTime() <= now.getTime() &&
      now.getTime() >= getThirdWeekendExpiryIST(group.releaseDate).getTime()
    ) {
      continue;
    }

    const languages =
      group.languages.size > 0 ? Array.from(group.languages) : ["Telugu"];

    const openLanguages = new Set<string>();
    if (group.hasBookNow) {
      if (group.variantLanguages.size > 0) {
        for (const lang of group.variantLanguages) openLanguages.add(lang);
      } else if (group.htmlOpenLanguages.size > 0) {
        for (const lang of group.htmlOpenLanguages) openLanguages.add(lang);
      } else if (languages.length === 1) {
        openLanguages.add(languages[0]);
      } else {
        for (const lang of languages) openLanguages.add(lang);
      }
    }

    for (const language of languages) {
      const bookingStatus: MovieBookingStatus =
        group.hasBookNow && openLanguages.has(language)
          ? "BOOKINGS_OPEN"
          : "COMING_SOON";
      const districtSlug = encodeMovieSlugWithLanguage(
        group.canonicalSlug,
        language
      );

      expanded.push({
        districtSlug,
        districtUrl: buildDistrictMovieUrl(districtSlug),
        title: group.title,
        language,
        posterUrl: group.posterUrl,
        releaseDate: group.releaseDate,
        bookingStatus,
        releaseLabel:
          bookingStatus === "BOOKINGS_OPEN"
            ? `Now Showing • ${language}`
            : formatReleaseShort(group.releaseDate, language),
        posterGradient: group.posterGradient,
      });
    }
  }

  return expanded;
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
        // Skip TMDB fallback movies whose 3rd theatrical weekend has already ended
        if (
          releaseDate &&
          releaseDate.getTime() <= now.getTime() &&
          now.getTime() >= getThirdWeekendExpiryIST(releaseDate).getTime()
        ) {
          return;
        }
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

function matchDistrictTheatre(rawCinemaName: string, city?: CityCode): TheatreOption | null {
  const theatres = city === "bengaluru" ? BENGALURU_DISTRICT_THEATRES : DISTRICT_THEATRES;
  const lower = rawCinemaName.toLowerCase();
  const normalized = normalizeCinemaName(rawCinemaName);

  // 1. Exact or normalized substring match against venue name
  const exactNameMatch = theatres.find((t) => {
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
  for (const t of theatres) {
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

  for (const t of theatres) {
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

interface DistrictLanguageBucket {
  title: string;
  key: string;
  isEnabled?: boolean;
  isSelected?: boolean;
}

function findDistrictLanguageBuckets(node: unknown): DistrictLanguageBucket[] {
  const result: DistrictLanguageBucket[] = [];
  const stack: unknown[] = [node];

  while (stack.length > 0) {
    const curr = stack.pop();
    if (!curr || typeof curr !== "object") continue;
    if (Array.isArray(curr)) {
      for (const item of curr) stack.push(item);
      continue;
    }

    const rec = curr as Record<string, unknown>;
    if (
      (rec.bucketKey === "language" || rec.bucketName === "Language") &&
      Array.isArray(rec.buckets)
    ) {
      for (const b of rec.buckets) {
        if (
          b &&
          typeof b === "object" &&
          typeof (b as Record<string, unknown>).title === "string" &&
          typeof (b as Record<string, unknown>).key === "string"
        ) {
          const bRec = b as Record<string, unknown>;
          result.push({
            title: String(bRec.title),
            key: String(bRec.key),
            isEnabled:
              typeof bRec.isEnabled === "boolean" ? bRec.isEnabled : true,
            isSelected:
              typeof bRec.isSelected === "boolean" ? bRec.isSelected : false,
          });
        }
      }
      if (result.length > 0) return result;
    }

    for (const val of Object.values(rec)) {
      if (val && typeof val === "object") stack.push(val);
    }
  }

  return result;
}

function extractShowtimesFromJsonTree(
  node: unknown,
  districtUrl: string,
  venuesMap: Map<string, DistrictShowtimeVenue>,
  filters?: { city?: CityCode; targetDate?: string; targetLanguage?: string | null }
): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) {
      extractShowtimesFromJsonTree(item, districtUrl, venuesMap, filters);
    }
    return;
  }

  const record = node as Record<string, unknown>;
  const cinemaInfo =
    record.cinemaInfo && typeof record.cinemaInfo === "object"
      ? (record.cinemaInfo as Record<string, unknown>)
      : null;

  const rawCinemaName =
    typeof cinemaInfo?.name === "string"
      ? cinemaInfo.name
      : typeof cinemaInfo?.label === "string"
        ? cinemaInfo.label
        : typeof record.cinemaName === "string"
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
    const matched = matchDistrictTheatre(rawCinemaName, filters?.city);
    const theatreId = matched?.id || slugifyText(rawCinemaName);
    const theatreName = matched?.name || rawCinemaName.trim();

    const parsedShowtimes: ShowtimeBadge[] = [];
    for (const s of showsArray) {
      if (!s || typeof s !== "object") continue;
      const showRec = s as Record<string, unknown>;

      if (
        filters?.targetDate &&
        typeof showRec.showDate === "string" &&
        showRec.showDate !== filters.targetDate
      ) {
        continue;
      }

      if (filters?.targetLanguage) {
        const sessionLang =
          typeof showRec.lang === "string"
            ? showRec.lang
            : typeof showRec.language === "string"
              ? showRec.language
              : null;
        if (
          sessionLang &&
          normalizeLanguage(sessionLang).toLowerCase() !==
            filters.targetLanguage.toLowerCase()
        ) {
          continue;
        }
      }

      const rawTime = String(
        showRec.showTimeText ||
          showRec.time ||
          showRec.showTime ||
          showRec.startTime ||
          ""
      ).trim();
      const timeMatch = rawTime.match(/\d{1,2}:\d{2}\s*(AM|PM)?/i)?.[0];
      if (!timeMatch) continue;

      const format =
        typeof showRec.scrnFmt === "string"
          ? showRec.scrnFmt
          : typeof showRec.premiumLabel === "string"
            ? showRec.premiumLabel
            : typeof showRec.format === "string"
              ? showRec.format
              : typeof showRec.screenFormat === "string"
                ? showRec.screenFormat
                : matched?.formatTags[0];

      const availableSeats =
        typeof showRec.avail === "number"
          ? showRec.avail
          : typeof showRec.availableSeats === "number"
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
      extractShowtimesFromJsonTree(val, districtUrl, venuesMap, filters);
    }
  }
}

async function fetchDistrictShowtimesViaApify(
  movieSlug: string,
  targetDate: string,
  districtUrl: string,
  city: CityCode,
  targetLanguage: string | null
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
        city,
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
    extractShowtimesFromJsonTree(items, districtUrl, venuesMap, { city, targetDate, targetLanguage });
    return Array.from(venuesMap.values());
  } catch {
    return [];
  }
}

function buildSimulatedDistrictVenues(
  movieSlug: string,
  targetDate: string,
  city: CityCode,
  preferredTheatreIds?: string[]
): DistrictShowtimeVenue[] {
  const districtUrl = buildDistrictMovieUrl(movieSlug, targetDate, undefined, city);

  const theatres = city === "bengaluru" ? BENGALURU_DISTRICT_THEATRES : DISTRICT_THEATRES;
  const targetList =
    preferredTheatreIds &&
    preferredTheatreIds.length > 0 &&
    !preferredTheatreIds.includes(ANY_THEATRE_ID) &&
    !preferredTheatreIds.includes("ANY")
      ? theatres.filter((t) =>
          preferredTheatreIds.includes(t.id)
        )
      : theatres.slice(0, 6);

  const selectedVenues =
    targetList.length > 0 ? targetList : theatres.slice(0, 5);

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
  targetDate?: string,
  frmtid?: string,
  citySlug: string = DISTRICT_CITY
): string {
  const { baseSlug } = splitMovieSlug(movieSlug);
  if (baseSlug.startsWith("tmdb-") || baseSlug.startsWith("custom-")) {
    return `${DISTRICT_BASE_URL}/movies?city=${encodeURIComponent(citySlug)}`;
  }

  let pathSlug = baseSlug;
  if (pathSlug.includes(`-movie-tickets-in-${citySlug}`)) {
    // Already city-qualified
  } else if (pathSlug.includes("-movie-tickets-")) {
    pathSlug = pathSlug.replace(
      "-movie-tickets-",
      `-movie-tickets-in-${citySlug}-`
    );
  } else {
    pathSlug = `${pathSlug}-movie-tickets-in-${citySlug}`;
  }

  // District movie URLs require uppercase MV prefix (lowercase -mv123 returns 404)
  pathSlug = pathSlug.replace(/-mv(\d+)$/i, "-MV$1");

  const params = new URLSearchParams();
  if (targetDate) params.set("fromdate", targetDate);
  if (frmtid) params.set("frmtid", frmtid);
  const qs = params.toString();
  const base = `${DISTRICT_BASE_URL}/movies/${encodeURIComponent(pathSlug)}`;
  return qs ? `${base}?${qs}` : base;
}

function computeSha256(data: unknown): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(data))
    .digest("hex");
}

/**
 * Mode B: Showtime & Theatre Availability Checker exclusively on District (`district.in`).
 * Supports language-scoped polling (`slug::language` via `?frmtid=...&fromdate=...`),
 * city-specific slug routing (`hyderabad` | `bengaluru`), optional Apify fallback,
 * and Redis hash caching.
 */
export async function fetchDistrictShowtimes(
  movieSlug: string,
  targetDate: string,
  options?: {
    city?: CityCode;
    forceSimulate?: boolean;
    preferredTheatreIds?: string[];
  }
): Promise<DistrictShowtimePollResult> {
  const citySlug = getCityConfig(options?.city).districtCitySlug;
  const simulateEnabled =
    options?.forceSimulate || process.env.SIMULATE_OPEN === "true";

  const { baseSlug, targetLanguage } = splitMovieSlug(movieSlug);
  const districtUrl = buildDistrictMovieUrl(
    movieSlug,
    targetDate,
    undefined,
    citySlug
  );
  let venues: DistrictShowtimeVenue[] = [];
  let source: DistrictShowtimePollResult["source"] = "NONE";

  if (simulateEnabled) {
    venues = buildSimulatedDistrictVenues(
      movieSlug,
      targetDate,
      getCityConfig(options?.city).code,
      options?.preferredTheatreIds
    );
    source = "SIMULATED";
  } else {
    const cityQualifiedUrl = buildDistrictMovieUrl(
      baseSlug,
      targetDate,
      undefined,
      citySlug
    );
    const directSlugUrl = `${DISTRICT_BASE_URL}/movies/${encodeURIComponent(
      baseSlug
    )}?city=${encodeURIComponent(citySlug)}&fromdate=${encodeURIComponent(
      targetDate
    )}`;
    const candidateUrls =
      cityQualifiedUrl === directSlugUrl
        ? [cityQualifiedUrl]
        : [cityQualifiedUrl, directSlugUrl];

    const venuesMap = new Map<string, DistrictShowtimeVenue>();

    for (const url of candidateUrls) {
      try {
        const res = await fetchDistrictPage(url, citySlug);
        if (!res.ok) continue;

        const html = await res.text();
        if (!html || html.length < 100) continue;

        let activeUrl = url;
        let $ = cheerio.load(html);
        let parsedNextData: unknown = null;

        const nextDataRaw = $("#__NEXT_DATA__").html();
        if (nextDataRaw) {
          try {
            parsedNextData = JSON.parse(nextDataRaw) as unknown;
          } catch {
            parsedNextData = null;
          }
        }

        // If the alert is scoped to a specific language, check District's language filter buckets
        if (parsedNextData && targetLanguage) {
          const langBuckets = findDistrictLanguageBuckets(parsedNextData);
          if (langBuckets.length > 0) {
            const matchedBucket = langBuckets.find(
              (b) =>
                b.isEnabled !== false &&
                normalizeLanguage(b.title).toLowerCase() ===
                  targetLanguage.toLowerCase()
            );

            if (!matchedBucket) {
              // Other languages are open, but the user's requested language has NOT opened yet
              break;
            }

            if (!matchedBucket.isSelected && matchedBucket.key) {
              const langUrl = buildDistrictMovieUrl(
                baseSlug,
                targetDate,
                matchedBucket.key,
                citySlug
              );
              const langRes = await fetchDistrictPage(langUrl, citySlug);
              if (langRes.ok) {
                const langHtml = await langRes.text();
                if (langHtml && langHtml.length >= 100) {
                  activeUrl = langUrl;
                  $ = cheerio.load(langHtml);
                  const langNextRaw = $("#__NEXT_DATA__").html();
                  if (langNextRaw) {
                    try {
                      parsedNextData = JSON.parse(langNextRaw) as unknown;
                    } catch {
                      parsedNextData = null;
                    }
                  }
                }
              }
            } else if (matchedBucket.key) {
              activeUrl = buildDistrictMovieUrl(
                baseSlug,
                targetDate,
                matchedBucket.key,
                citySlug
              );
            }
          }
        }

        if (parsedNextData) {
          extractShowtimesFromJsonTree(parsedNextData, activeUrl, venuesMap, {
            city: options?.city,
            targetDate,
            targetLanguage,
          });
        }

        // DOM fallback for cinema blocks (used only if SSR JSON yielded no venues)
        if (venuesMap.size === 0) {
          $("[data-cinema-name], .cinema-row, .theatre-card").each((_, el) => {
            const rawCinemaName =
              $(el).attr("data-cinema-name") ||
              $(el).find("h3, h4, .cinema-name").first().text().trim();
            if (!rawCinemaName) return;

            const matched = matchDistrictTheatre(rawCinemaName, options?.city);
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
                districtUrl: activeUrl,
              });
            }
          });
        }

        if (venuesMap.size > 0) {
          venues = Array.from(venuesMap.values());
          source = "DISTRICT_LIVE";
          break;
        }

        // Canonical city URL loaded valid SSR data with 0 venues; skip fallback URL to avoid duplicate proxy hits
        if (parsedNextData) {
          break;
        }
      } catch {
        // Blocked or timed out
      }
    }

    // Optional Apify District Adapter if direct fetch failed/blocked
    if (venues.length === 0 && process.env.APIFY_TOKEN?.trim()) {
      const apifyVenues = await fetchDistrictShowtimesViaApify(
        baseSlug,
        targetDate,
        districtUrl,
        getCityConfig(options?.city).code,
        targetLanguage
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
    const hashKey = getDistrictHashKey(movieSlug, targetDate, citySlug);
    const previousHash = await redis.get<string>(hashKey);
    changed = previousHash !== payloadHash && venues.length > 0;
    if (previousHash !== payloadHash) {
      await redis.set(hashKey, payloadHash, { ex: 86400 });
    }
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

const MISSING_GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * Soft-archives stale District cached movies instead of hard-deleting them.
 * Respects `keepActiveOverride = true`.
 */
async function archiveStaleCachedMovies(
  now: Date,
  options?: {
    source: MovieDataSource;
    discoveredSlugs: string[];
  }
): Promise<number> {
  const cutoff = getStaleCutoffDate(now);
  const missingGraceCutoff = new Date(now.getTime() - MISSING_GRACE_MS);

  const orConditions: Record<string, unknown>[] = [
    {
      AND: [
        { releaseDate: { lt: cutoff } },
        { bookingStatus: { not: "BOOKINGS_OPEN" } },
      ],
    },
  ];

  if (
    options?.source === "DISTRICT_LIVE" &&
    options.discoveredSlugs.length >= 10
  ) {
    // 1. Immediately soft-archive TMDB fallback rows once live District data succeeds
    orConditions.push({
      districtSlug: { startsWith: "tmdb-" },
    });
    // 2. Soft-archive legacy un-suffixed entries replaced by ::language entries
    orConditions.push({
      AND: [
        { districtSlug: { notIn: options.discoveredSlugs } },
        { NOT: { districtSlug: { contains: "::" } } },
      ],
    });
    // 3. Soft-archive movies not seen on District for > 24h or past release window
    orConditions.push({
      AND: [
        { districtSlug: { notIn: options.discoveredSlugs } },
        {
          OR: [
            { lastUpdatedAt: { lt: missingGraceCutoff } },
            { releaseDate: { lt: cutoff } },
          ],
        },
      ],
    });
  }

  const archivedStale = await prisma.cachedMovie.updateMany({
    where: {
      archivedAt: null,
      keepActiveOverride: false,
      OR: orConditions as never,
    },
    data: {
      archivedAt: now,
      archiveReason: ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED,
    },
  });
  return archivedStale.count;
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

  const archivedLegacyCount = await archiveStaleCachedMovies(now, {
    source,
    discoveredSlugs: discovered.map((item) => item.districtSlug),
  });

  const demandGroups = await prisma.alert.groupBy({
    by: ["movieId"],
    where: { status: "MONITORING" },
    _count: { _all: true },
  });
  const demandByMovie = new Map<string, number>();
  for (const row of demandGroups) {
    demandByMovie.set(row.movieId, row._count._all);
  }

  const existingRows = await prisma.cachedMovie.findMany();
  const existingBySlug = new Map(
    existingRows.map((row) => [row.districtSlug, row])
  );

  // When falling back to TMDB, skip candidates that duplicate already-active District titles
  if (source === "TMDB_INDIA_FALLBACK") {
    const activeDistrictTitles = new Set(
      existingRows
        .filter(
          (row) =>
            !row.archivedAt &&
            !row.districtSlug.startsWith("tmdb-") &&
            !row.districtSlug.startsWith("custom-")
        )
        .map((row) => normalizeMovieTitle(row.title))
        .filter(Boolean)
    );
    discovered = discovered.filter(
      (item) => !activeDistrictTitles.has(normalizeMovieTitle(item.title))
    );
  }

  const toCreate: {
    districtSlug: string;
    districtUrl: string;
    title: string;
    language: string;
    posterUrl: string | null;
    releaseDate: Date | null;
    bookingStatus: MovieBookingStatus;
    firstSeenAt: Date;
    expiresAt: Date;
    isNewArrival: boolean;
    activeAlertCount: number;
    releaseLabel: string;
    posterGradient: string;
  }[] = [];

  const toUpdate: {
    districtSlug: string;
    data: {
      districtUrl: string;
      title: string;
      language: string;
      posterUrl: string | null;
      releaseDate: Date | null;
      expiresAt?: Date;
      bookingStatus: MovieBookingStatus;
      isNewArrival: boolean;
      activeAlertCount: number;
      releaseLabel: string;
      lastUpdatedAt?: Date;
    };
  }[] = [];

  for (const item of discovered) {
    const existing = existingBySlug.get(item.districtSlug);
    const activeAlertCount = demandByMovie.get(item.districtSlug) ?? 0;

    if (!existing) {
      const anchor = item.releaseDate ?? now;
      toCreate.push({
        districtSlug: item.districtSlug,
        districtUrl: item.districtUrl,
        title: item.title,
        language: item.language,
        posterUrl: item.posterUrl,
        releaseDate: item.releaseDate,
        bookingStatus: item.bookingStatus,
        firstSeenAt: now,
        expiresAt: getThirdWeekendExpiryIST(anchor),
        isNewArrival: true,
        activeAlertCount,
        releaseLabel: item.releaseLabel,
        posterGradient: item.posterGradient,
      });
    } else {
      const transitionedToOpen =
        existing.bookingStatus === "COMING_SOON" &&
        item.bookingStatus === "BOOKINGS_OPEN";
      const resolvedReleaseDate = item.releaseDate ?? existing.releaseDate;
      const shouldRecomputeExpiry =
        !existing.expiresAt ||
        (item.releaseDate &&
          (!existing.releaseDate ||
            item.releaseDate.getTime() !== existing.releaseDate.getTime()));

      toUpdate.push({
        districtSlug: item.districtSlug,
        data: {
          districtUrl: item.districtUrl,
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
          isNewArrival: isWithin48Hours(existing.firstSeenAt, now),
          activeAlertCount,
          releaseLabel: item.releaseLabel || existing.releaseLabel,
          ...(transitionedToOpen ? { lastUpdatedAt: now } : {}),
        },
      });
    }
  }

  if (toCreate.length > 0) {
    await prisma.cachedMovie.createMany({
      data: toCreate,
      skipDuplicates: true,
    });
  }

  const BATCH_SIZE = 10;
  for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
    const batch = toUpdate.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map((entry) =>
        prisma.cachedMovie.update({
          where: { districtSlug: entry.districtSlug },
          data: entry.data,
        })
      )
    );
  }

  const sweepSummary = await runDistrictMovieExpirySweep(now);
  const purgedCount = archivedLegacyCount + sweepSummary.archived;

  const allCached = await prisma.cachedMovie.findMany();
  const ranked = rankAndSerializeMovies(allCached, now);

  if (redis) {
    const proxied = hasDistrictProxyConfigured();
    const isLive = source === "DISTRICT_LIVE";
    const rankedTtl = isLive
      ? proxied
        ? PROXIED_RANKED_CACHE_TTL_SECONDS
        : RANKED_CACHE_TTL_SECONDS
      : FALLBACK_SYNC_THROTTLE_TTL_SECONDS;
    const syncTtl = isLive
      ? proxied
        ? PROXIED_SYNC_THROTTLE_TTL_SECONDS
        : SYNC_THROTTLE_TTL_SECONDS
      : FALLBACK_SYNC_THROTTLE_TTL_SECONDS;

    if (ranked.length > 0) {
      await redis.set(HYD_MOVIES_RANKED_KEY, ranked, {
        ex: rankedTtl,
      });
    }
    await redis.set(HYD_MOVIES_LAST_SYNC_KEY, now.toISOString(), {
      ex: syncTtl,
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
