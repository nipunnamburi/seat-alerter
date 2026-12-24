import { sourcePlatform } from "./source-url";
import type { City, ParsedUrlMetadata, Platform } from "./types";

/**
 * Strict date regex matching YYYYMMDD only when bounded by start/end or `/`,
 * so BookMyShow movie IDs like `ET00123456` are never misread as dates.
 */
export const STRICT_COMPACT_DATE_REGEX =
  /(?:^|\/)(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:\/|$)/;

const ISO_DATE_REGEX = /^(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const KNOWN_LANGUAGES = [
  "telugu",
  "hindi",
  "tamil",
  "kannada",
  "malayalam",
  "english",
  "marathi",
  "bengali",
  "punjabi",
  "japanese",
  "korean",
];

const RESERVED_SEGMENTS = new Set([
  "movies",
  "movie",
  "events",
  "event",
  "seat-layout",
  "seatlayout",
  "seats",
  "buytickets",
  "book-tickets",
  "cinemas",
  "cinema",
  "venues",
  "venue",
  "theatres",
  "theatre",
  "showtimes",
  "shows",
  "explore",
  "hyderabad",
  "bengaluru",
  "bangalore",
  "hyd",
  "blr",
  "secunderabad",
]);

function titleCase(raw: string): string {
  return raw
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function cleanDecoded(val: string | null | undefined): string | null {
  if (!val) return null;
  try {
    const decoded = decodeURIComponent(val.replace(/\+/g, " ")).trim();
    return decoded.length > 0 ? decoded : null;
  } catch {
    return val.trim() || null;
  }
}

export function normalizePlatform(raw: string | null | undefined): Platform | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (lower.includes("district") || lower.includes("insider") || lower.includes("paytm")) {
    return "district";
  }
  if (lower.includes("bookmyshow") || lower.includes("bms")) {
    return "bookmyshow";
  }
  return null;
}

export function normalizeCity(raw: string | null | undefined): City | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (
    lower.includes("hyderabad") ||
    /\bhyd\b/.test(lower) ||
    lower.includes("secunderabad") ||
    /-hyd(?:-|$)/.test(lower)
  ) {
    return "hyderabad";
  }
  if (
    lower.includes("bengaluru") ||
    lower.includes("bangalore") ||
    /\bblr\b/.test(lower) ||
    /-blr(?:-|$)/.test(lower) ||
    /-bang(?:-|$)/.test(lower)
  ) {
    return "bengaluru";
  }
  return null;
}

/**
 * Normalize time strings like "19:30", "7:30pm", "07:30 PM", "7.30 PM", "1930" to "07:30 PM".
 */
export function normalizeShowTimeIst(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\./g, ":").toUpperCase();

  // 12-hour format e.g. "7:30 PM" or "07:30PM"
  const m12 = cleaned.match(/(?:^|[^\d])(1[0-2]|0?[1-9]):([0-5]\d)\s*(AM|PM)(?:$|[^A-Z])/);
  if (m12) {
    const hh = m12[1].padStart(2, "0");
    const mm = m12[2];
    return `${hh}:${mm} ${m12[3]}`;
  }

  // 24-hour format e.g. "19:30" or ISO "2026-12-26T19:30:00+05:30"
  const m24 = cleaned.match(/(?:^|[^\d])([01]?\d|2[0-3]):([0-5]\d)(?:[:]|$|[^\d])/);
  if (m24) {
    let hour = Number(m24[1]);
    const mm = m24[2];
    const suffix = hour >= 12 ? "PM" : "AM";
    hour = hour % 12 || 12;
    return `${String(hour).padStart(2, "0")}:${mm} ${suffix}`;
  }

  // Compact 4-digit query param e.g. "1930"
  const mCompact = cleaned.match(/^([01]\d|2[0-3])([0-5]\d)$/);
  if (mCompact) {
    let hour = Number(mCompact[1]);
    const mm = mCompact[2];
    const suffix = hour >= 12 ? "PM" : "AM";
    hour = hour % 12 || 12;
    return `${String(hour).padStart(2, "0")}:${mm} ${suffix}`;
  }

  return null;
}

export function extractDateFromText(input: string | null | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (ISO_DATE_REGEX.test(trimmed)) return trimmed;

  const isoInText = trimmed.match(/(?:^|[^\d])(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?:$|[^\d])/);
  if (isoInText) return `${isoInText[1]}-${isoInText[2]}-${isoInText[3]}`;

  const compactMatch = trimmed.match(STRICT_COMPACT_DATE_REGEX);
  if (compactMatch) {
    return `${compactMatch[1]}-${compactMatch[2]}-${compactMatch[3]}`;
  }
  return null;
}

export function detectLanguage(text: string): string | null {
  const lower = text.toLowerCase();
  for (const lang of KNOWN_LANGUAGES) {
    if (new RegExp(`(?:^|[-_\\s/(),.])${lang}(?:$|[-_\\s/(),.])`, "i").test(lower)) {
      return titleCase(lang);
    }
  }
  return null;
}

function isOpaqueIdSegment(seg: string): boolean {
  if (!seg) return true;
  if (/^ET\d{6,12}$/i.test(seg)) return true;
  if (/^(MV|CD|CN|EVT|SH)\d{4,12}$/i.test(seg)) return true;
  if (/^\d{4,}$/.test(seg)) return true; // compact dates or numeric IDs
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(seg)) return true; // UUID
  if (/^movie-[a-z]{2,6}-ET\d+/i.test(seg)) return true;
  if (/^[A-Z]{3,6}$/.test(seg)) return true; // BMS venue code like AMBG, PVRK
  // District /seat-layout/[frmtid] opaque alphanumeric token like "b4m2s9gsybr" (no hyphens, mixes letters & digits)
  if (/^[a-z0-9]{8,16}$/i.test(seg) && /[a-z]/i.test(seg) && /\d/.test(seg)) return true;
  return false;
}

/**
 * Extract showDate (YYYY-MM-DD) and showTimeIst ("06:00 PM") from a District
 * `sessionid` / `encsessionid` token such as `35706__1798201800__484__2444856`,
 * where the second double-underscore segment is a Unix epoch timestamp in seconds.
 */
export function parseDistrictSessionEpoch(
  sessionId: string | null | undefined
): { showDate: string; showTimeIst: string; cinemaId?: string } | null {
  if (!sessionId) return null;
  const match = sessionId.match(/(?:^|[-_])(\d{3,10})__(\d{10})__/);
  if (!match) return null;
  const epochSec = Number(match[2]);
  if (!Number.isFinite(epochSec) || epochSec < 1_600_000_000 || epochSec > 2_500_000_000) {
    return null;
  }
  const dateObj = new Date(epochSec * 1000);
  if (Number.isNaN(dateObj.getTime())) return null;

  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(dateObj);
  const y = dateParts.find((p) => p.type === "year")?.value;
  const m = dateParts.find((p) => p.type === "month")?.value;
  const d = dateParts.find((p) => p.type === "day")?.value;
  if (!y || !m || !d) return null;

  const timeParts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(dateObj);
  const hh = (timeParts.find((p) => p.type === "hour")?.value ?? "12").padStart(2, "0");
  const mm = (timeParts.find((p) => p.type === "minute")?.value ?? "00").padStart(2, "0");
  const dp = (timeParts.find((p) => p.type === "dayPeriod")?.value ?? "PM").toUpperCase();

  return {
    showDate: `${y}-${m}-${d}`,
    showTimeIst: `${hh}:${mm} ${dp}`,
    cinemaId: match[1],
  };
}

function stripMovieCodeSuffix(slug: string): { cleaned: string; code: string | null } {
  const bmsMatch = slug.match(/\b(ET\d{6,10})\b/i);
  if (bmsMatch) {
    return {
      cleaned: slug.replace(bmsMatch[0], "").replace(/[-_]+$/g, "").replace(/^[-_]+/g, ""),
      code: bmsMatch[1].toUpperCase(),
    };
  }
  const distMatch = slug.match(/-(MV\d{4,10}|CD\d{4,10}|\d{5,12})$/i);
  if (distMatch) {
    return {
      cleaned: slug.slice(0, distMatch.index).replace(/[-_]+$/g, ""),
      code: distMatch[1].toUpperCase(),
    };
  }
  return { cleaned: slug, code: null };
}

function cleanSlugForMovieTitle(rawSlug: string): {
  title: string | null;
  city: City | null;
  language: string | null;
  code: string | null;
} {
  let s = rawSlug.trim();
  const { cleaned, code } = stripMovieCodeSuffix(s);
  s = cleaned;

  let city: City | null = null;
  let language: string | null = null;

  // Extract trailing "-in-hyderabad" / "-in-bengaluru"
  const inCityMatch = s.match(/-in-([a-z-]+)$/i);
  if (inCityMatch) {
    city = normalizeCity(inCityMatch[1]);
    s = s.slice(0, inCityMatch.index);
  }

  // Strip common booking suffixes
  s = s
    .replace(/-movie-tickets-online$/i, "")
    .replace(/-movie-tickets$/i, "")
    .replace(/-tickets-online$/i, "")
    .replace(/-tickets$/i, "")
    .replace(/-showtimes$/i, "")
    .replace(/-(hyderabad|bengaluru|bangalore|hyd|blr)$/i, "")
    .replace(/^(hyderabad|bengaluru|bangalore|hyd|blr)-/i, "")
    .replace(/[-_]+$/g, "")
    .replace(/^[-_]+/g, "");

  if (!city) {
    city = normalizeCity(rawSlug);
  }

  // Detect & optionally strip trailing language tag
  const detectedLang = detectLanguage(s);
  if (detectedLang) {
    language = detectedLang;
    const stripped = s.replace(new RegExp(`[-_\\s]+${detectedLang}$`, "i"), "");
    if (stripped.length >= 2) {
      s = stripped;
    }
  }

  const title = s && !RESERVED_SEGMENTS.has(s.toLowerCase()) ? titleCase(s) : null;
  return { title, city, language, code };
}

/**
 * Parse a District or BookMyShow movie/venue/seat-layout URL into best-effort metadata.
 * Never misreads BMS movie codes like `ET00123456` as dates.
 */
export function parseSeatWatchUrl(rawUrl: string): ParsedUrlMetadata {
  const notes: string[] = [];
  let url: URL;

  try {
    url = new URL(rawUrl.trim());
  } catch {
    return {
      platform: null,
      city: null,
      movieTitle: null,
      language: null,
      venueName: null,
      screen: null,
      showDate: null,
      showTimeIst: null,
      movieCode: null,
      notes: ["Invalid URL format. Paste a full https:// District or BookMyShow link."],
    };
  }

  const host = url.hostname.toLowerCase();
  const pathname = url.pathname;
  const segments = pathname.split("/").filter(Boolean);
  const params = url.searchParams;

  const platform = sourcePlatform(rawUrl);
  if (!platform) {
    notes.push("Domain is not recognized as District or BookMyShow; select platform manually.");
  }

  // City detection from query params or path segments
  let city =
    normalizeCity(params.get("city")) ||
    normalizeCity(params.get("region")) ||
    normalizeCity(params.get("location")) ||
    normalizeCity(params.get("cityName")) ||
    normalizeCity(pathname);

  // Strict date detection: prefer explicit query params first, then strict path regex
  const dateParam =
    params.get("fromdate") ||
    params.get("date") ||
    params.get("showDate") ||
    params.get("showdate") ||
    params.get("sessionDate") ||
    params.get("dt");
  let showDate = extractDateFromText(dateParam);
  if (!showDate) {
    const pathMatch = pathname.match(STRICT_COMPACT_DATE_REGEX);
    if (pathMatch) {
      showDate = `${pathMatch[1]}-${pathMatch[2]}-${pathMatch[3]}`;
    }
  }

  const timeParam =
    params.get("time") ||
    params.get("showTime") ||
    params.get("showtime") ||
    params.get("showTimeText") ||
    params.get("sessionTime") ||
    params.get("t");
  let showTimeIst = normalizeShowTimeIst(timeParam);

  // District seat-layout sessionid / encsessionid carries exact Unix epoch timestamp in IST
  const districtEpoch =
    platform === "district"
      ? parseDistrictSessionEpoch(params.get("sessionid")) ||
        parseDistrictSessionEpoch(params.get("encsessionid"))
      : null;
  if (districtEpoch) {
    if (!showDate) showDate = districtEpoch.showDate;
    if (!showTimeIst) showTimeIst = districtEpoch.showTimeIst;
    notes.push("Showtime decoded from the District session timestamp. Confirm it against the booking page.");
  }

  let movieTitle = cleanDecoded(
    params.get("movie") ||
      params.get("movieTitle") ||
      params.get("movieName") ||
      params.get("title")
  );
  let venueName = cleanDecoded(
    params.get("venue") ||
      params.get("venueName") ||
      params.get("cinema") ||
      params.get("cinemaName") ||
      params.get("theatre") ||
      params.get("theatreName")
  );
  let screen = cleanDecoded(
    params.get("screen") ||
      params.get("screenName") ||
      params.get("audi") ||
      params.get("auditorium") ||
      params.get("scrn")
  );
  let language = cleanDecoded(
    params.get("lang") || params.get("language") || params.get("movieLang")
  );
  let movieCode: string | null = cleanDecoded(params.get("contentid"));

  // Check for explicit movie codes in path (e.g. ET00123456)
  for (const seg of segments) {
    const etMatch = seg.match(/(ET\d{6,10})/i);
    if (etMatch) {
      movieCode = etMatch[1].toUpperCase();
    }
    if (!city) {
      if (/-hyd-/i.test(seg)) city = "hyderabad";
      if (/-blr-|-bang-/i.test(seg)) city = "bengaluru";
    }
  }

  if (platform === "bookmyshow") {
    // Supported shapes:
    // 1. /movies/{city}/{movie-slug}/buytickets/{ETcode}/{YYYYMMDD}
    // 2. /movies/{city}/{movie-slug}/{ETcode}
    // 3. /hyderabad/movies/{movie-slug}/{ETcode}
    // 4. /buytickets/{movie-slug}-{city}/movie-{city}-{ETcode}-MT/{YYYYMMDD}
    // 5. /cinemas/{city}/{venue-slug}/{code}/{YYYYMMDD}
    const moviesIdx = segments.findIndex((s) => s.toLowerCase() === "movies");
    const buyticketsIdx = segments.findIndex((s) => s.toLowerCase() === "buytickets");

    // Extract from /movies/... first (handles shape 1, 2, 3 without being fooled by /buytickets/{ETcode})
    if (moviesIdx !== -1 && !movieTitle) {
      const afterMovies = segments.slice(moviesIdx + 1);
      for (const seg of afterMovies) {
        if (RESERVED_SEGMENTS.has(seg.toLowerCase())) continue;
        if (isOpaqueIdSegment(seg)) continue;
        const parsedSlug = cleanSlugForMovieTitle(seg);
        if (parsedSlug.title) {
          movieTitle = parsedSlug.title;
          if (!city && parsedSlug.city) city = parsedSlug.city;
          if (!language && parsedSlug.language) language = parsedSlug.language;
          if (!movieCode && parsedSlug.code) movieCode = parsedSlug.code;
          break;
        }
      }
    }

    // Handle /buytickets/{movie-slug}-{city}/...
    if (buyticketsIdx !== -1 && !movieTitle) {
      const nextSeg = segments[buyticketsIdx + 1];
      if (nextSeg && !isOpaqueIdSegment(nextSeg) && !RESERVED_SEGMENTS.has(nextSeg.toLowerCase())) {
        const parsedSlug = cleanSlugForMovieTitle(nextSeg);
        if (parsedSlug.title) {
          movieTitle = parsedSlug.title;
          if (!city && parsedSlug.city) city = parsedSlug.city;
          if (!language && parsedSlug.language) language = parsedSlug.language;
          if (!movieCode && parsedSlug.code) movieCode = parsedSlug.code;
        }
      }
      if (segments[buyticketsIdx + 3] && !showDate) {
        showDate = extractDateFromText(segments[buyticketsIdx + 3]);
      }
    }

    // Venue extraction from /cinemas/... or /venues/...
    const cinemasIdx = segments.findIndex(
      (s) => s.toLowerCase() === "cinemas" || s.toLowerCase() === "venues"
    );
    if (cinemasIdx !== -1 && !venueName) {
      const after = segments.slice(cinemasIdx + 1);
      for (const seg of after) {
        if (RESERVED_SEGMENTS.has(seg.toLowerCase())) continue;
        if (isOpaqueIdSegment(seg)) continue;
        const { cleaned } = stripMovieCodeSuffix(seg);
        if (cleaned) {
          venueName = titleCase(cleaned);
          break;
        }
      }
    }

    notes.push(
      "URL fields are hints. Confirm missing metadata against the exact booking page."
    );
  } else if (platform === "district") {
    // Supported shapes:
    // 1. /movies/{slug}-movie-tickets-in-{city}-MV123456
    // 2. /movies/{city}/{slug}
    // 3. /movies/{slug}/{cinema-slug}
    // 4. /cinemas/{venue-slug}-{city}-CD12345
    const moviesIdx = segments.findIndex((s) => s.toLowerCase() === "movies");
    if (moviesIdx !== -1) {
      const afterMovies = segments.slice(moviesIdx + 1);
      for (const seg of afterMovies) {
        if (RESERVED_SEGMENTS.has(seg.toLowerCase())) continue;
        if (isOpaqueIdSegment(seg)) continue;
        const parsedSlug = cleanSlugForMovieTitle(seg);
        if (!movieTitle && parsedSlug.title) {
          movieTitle = parsedSlug.title;
          if (!city && parsedSlug.city) city = parsedSlug.city;
          if (!language && parsedSlug.language) language = parsedSlug.language;
          if (!movieCode && parsedSlug.code) movieCode = parsedSlug.code;
          continue;
        }
        // If movieTitle is already set and a second descriptive slug exists after it, treat as venue
        if (movieTitle && !venueName && parsedSlug.title) {
          venueName = parsedSlug.title;
          break;
        }
      }
    }

    const venueIdx = segments.findIndex(
      (s) =>
        s.toLowerCase() === "cinemas" ||
        s.toLowerCase() === "cinema" ||
        s.toLowerCase() === "theatre" ||
        s.toLowerCase() === "theatres" ||
        s.toLowerCase() === "venues"
    );
    if (venueIdx !== -1 && !venueName) {
      const after = segments.slice(venueIdx + 1);
      for (const seg of after) {
        if (RESERVED_SEGMENTS.has(seg.toLowerCase())) continue;
        if (isOpaqueIdSegment(seg)) continue;
        const { cleaned } = stripMovieCodeSuffix(seg);
        const stripped = cleaned.replace(/-in-(hyderabad|bengaluru|bangalore)$/i, "");
        if (stripped) {
          venueName = titleCase(stripped);
          break;
        }
      }
    }
  } else {
    // Generic fallback
    if (!movieTitle && segments.length > 0) {
      const candidate = segments.find(
        (s) => !RESERVED_SEGMENTS.has(s.toLowerCase()) && !isOpaqueIdSegment(s)
      );
      if (candidate) movieTitle = titleCase(candidate);
    }
  }

  if (!language && movieTitle) {
    const parenLang = movieTitle.match(/\(([^)]+)\)/);
    if (parenLang) {
      language = detectLanguage(parenLang[1]);
    }
  }

  return {
    platform,
    city,
    movieTitle,
    language,
    venueName,
    screen,
    showDate,
    showTimeIst,
    movieCode,
    notes,
  };
}

/**
 * Build a direct CTA URL linking to the exact show with helpful query hints
 * (`fromdate`, `date`, `seats`). Checkout/payment always remains manual.
 */
export function buildShowDeepLink(options: {
  sourceUrl: string;
  platform: Platform;
  showDate: string;
  seatIds?: string[];
}): string {
  try {
    const url = new URL(options.sourceUrl);
    if (options.showDate && ISO_DATE_REGEX.test(options.showDate)) {
      if (options.platform === "district") {
        url.searchParams.set("fromdate", options.showDate);
      } else {
        url.searchParams.set("date", options.showDate.replace(/-/g, ""));
      }
    }
    if (options.seatIds && options.seatIds.length > 0) {
      url.searchParams.set("seats", options.seatIds.slice(0, 12).join(","));
    }
    return url.toString();
  } catch {
    return options.sourceUrl;
  }
}
