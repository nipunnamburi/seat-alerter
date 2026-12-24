import * as cheerio from "cheerio";
import type { BmsShowtimeSlot } from "@/backend/lib/providers/bookmyshow/types";

const SHOWTIME_REGEX = /\b(?:0?[1-9]|1[0-2]):[0-5]\d\s?(?:AM|PM)\b/gi;

export function normalizeBmsMovieKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function cleanShowTimes(times: string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of times) {
    const val = raw.trim().replace(/\s+/g, " ").toUpperCase();
    if (!val || seen.has(val)) continue;
    seen.add(val);
    cleaned.push(val);
  }
  return cleaned;
}

function extractBalancedJson(source: string, startIdx: number): string | null {
  const openChar = source[startIdx];
  const closeChar = openChar === "[" ? "]" : "}";
  let depth = 0;
  let inString = false;
  let escapeNext = false;

  for (let i = startIdx; i < source.length; i++) {
    const ch = source[i];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (ch === "\\" && inString) {
      escapeNext = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) {
        return source.slice(startIdx, i + 1);
      }
    }
  }
  return null;
}

function walkObjectForShowtimes(
  node: unknown,
  fallbackShowDate: string,
  fallbackBookingUrl: string | undefined,
  collector: BmsShowtimeSlot[],
  depth = 0
): void {
  if (!node || depth > 12) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      walkObjectForShowtimes(
        item,
        fallbackShowDate,
        fallbackBookingUrl,
        collector,
        depth + 1
      );
    }
    return;
  }

  if (typeof node !== "object") return;
  const obj = node as Record<string, unknown>;

  const movieTitleCandidate =
    typeof obj.EventTitle === "string"
      ? obj.EventTitle
      : typeof obj.eventTitle === "string"
        ? obj.eventTitle
        : typeof obj.movieTitle === "string"
          ? obj.movieTitle
          : typeof obj.title === "string"
            ? obj.title
            : typeof obj.name === "string" &&
                (Array.isArray(obj.ShowTimes) ||
                  Array.isArray(obj.showTimes) ||
                  Array.isArray(obj.showtimes) ||
                  Array.isArray(obj.sessions))
              ? obj.name
              : null;

  const rawShowsList =
    Array.isArray(obj.ShowTimes)
      ? obj.ShowTimes
      : Array.isArray(obj.showTimes)
        ? obj.showTimes
        : Array.isArray(obj.showtimes)
          ? obj.showtimes
          : Array.isArray(obj.sessions)
            ? obj.sessions
            : null;

  if (movieTitleCandidate && rawShowsList && rawShowsList.length > 0) {
    const extractedTimes: string[] = [];
    for (const entry of rawShowsList) {
      if (typeof entry === "string") {
        extractedTimes.push(entry);
      } else if (entry && typeof entry === "object") {
        const sObj = entry as Record<string, unknown>;
        const t =
          sObj.ShowTime ??
          sObj.showTime ??
          sObj.time ??
          sObj.displayTime ??
          sObj.label;
        if (typeof t === "string") {
          extractedTimes.push(t);
        }
      }
    }

    const showTimes = cleanShowTimes(extractedTimes);
    const title = movieTitleCandidate.trim();
    if (title && showTimes.length > 0) {
      const showDate =
        typeof obj.ShowDateCode === "string" && /^\d{8}$/.test(obj.ShowDateCode)
          ? `${obj.ShowDateCode.slice(0, 4)}-${obj.ShowDateCode.slice(4, 6)}-${obj.ShowDateCode.slice(6, 8)}`
          : typeof obj.showDate === "string" &&
              /^\d{4}-\d{2}-\d{2}$/.test(obj.showDate)
            ? obj.showDate
            : fallbackShowDate;

      const format =
        typeof obj.EventDimension === "string"
          ? obj.EventDimension
          : typeof obj.format === "string"
            ? obj.format
            : undefined;

      const bookingUrl =
        typeof obj.EventURL === "string"
          ? obj.EventURL
          : typeof obj.bookingUrl === "string"
            ? obj.bookingUrl
            : fallbackBookingUrl;

      collector.push({
        movieTitle: title,
        movieKey: normalizeBmsMovieKey(title),
        showDate,
        showTimes,
        format,
        bookingUrl,
      });
    }
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === "object") {
      walkObjectForShowtimes(
        val,
        fallbackShowDate,
        fallbackBookingUrl,
        collector,
        depth + 1
      );
    }
  }
}

function mergeSlots(slots: BmsShowtimeSlot[]): BmsShowtimeSlot[] {
  const byKey = new Map<string, BmsShowtimeSlot>();
  for (const slot of slots) {
    if (!slot.movieTitle || !slot.movieKey || slot.showTimes.length === 0) {
      continue;
    }
    const key = `${slot.movieKey}::${slot.showDate}::${slot.format ?? ""}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        ...slot,
        showTimes: cleanShowTimes(slot.showTimes),
      });
    } else {
      existing.showTimes = cleanShowTimes([
        ...existing.showTimes,
        ...slot.showTimes,
      ]);
      if (!existing.bookingUrl && slot.bookingUrl) {
        existing.bookingUrl = slot.bookingUrl;
      }
    }
  }
  return Array.from(byKey.values());
}

/**
 * Defensively parses BookMyShow venue HTML / embedded JSON into normalized BmsShowtimeSlot records.
 */
export function parseBmsVenueHtml(
  html: string,
  fallbackShowDate: string,
  fallbackBookingUrl?: string
): BmsShowtimeSlot[] {
  if (!html || !html.trim()) return [];

  const collected: BmsShowtimeSlot[] = [];

  try {
    const $ = cheerio.load(html);

    // 1. Inspect JSON-LD blocks (ScreeningEvent / MovieTheater / Event)
    $('script[type="application/ld+json"]').each((_, el) => {
      const raw = $(el).html();
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as unknown;
        walkObjectForShowtimes(
          parsed,
          fallbackShowDate,
          fallbackBookingUrl,
          collected
        );
      } catch {
        // Ignore invalid JSON-LD blocks
      }
    });

    // 2. Inspect Next.js __NEXT_DATA__ or window.__INITIAL_STATE__ payloads
    const nextDataRaw = $("#__NEXT_DATA__").html();
    if (nextDataRaw) {
      try {
        const parsed = JSON.parse(nextDataRaw) as unknown;
        walkObjectForShowtimes(
          parsed,
          fallbackShowDate,
          fallbackBookingUrl,
          collected
        );
      } catch {
        // Ignore malformed __NEXT_DATA__
      }
    }

    $("script").each((_, el) => {
      const scriptText = $(el).html() || "";
      if (
        !scriptText.includes("__INITIAL_STATE__") &&
        !scriptText.includes("ShowTimes") &&
        !scriptText.includes("showTimes")
      ) {
        return;
      }
      const markerIdx = scriptText.indexOf("__INITIAL_STATE__");
      if (markerIdx !== -1) {
        const braceIdx = scriptText.indexOf("{", markerIdx);
        if (braceIdx !== -1) {
          const jsonSlice = extractBalancedJson(scriptText, braceIdx);
          if (jsonSlice) {
            try {
              const parsed = JSON.parse(jsonSlice) as unknown;
              walkObjectForShowtimes(
                parsed,
                fallbackShowDate,
                fallbackBookingUrl,
                collected
              );
            } catch {
              // Ignore malformed state block
            }
          }
        }
      }
    });

    // 3. Fallback DOM extraction on venue showtime listing nodes
    if (collected.length === 0) {
      $("[data-movie], .list, .listing-info, [data-event-name]").each(
        (_, container) => {
          const $node = $(container);
          const title = (
            $node.attr("data-movie") ||
            $node.attr("data-event-name") ||
            $node.find(".__name, .movie-name, a[href*='/movies/']").first().text()
          )
            .replace(/\s+/g, " ")
            .trim();

          if (!title) return;

          const times: string[] = [];
          $node
            .find(".showtime-pill, [data-showtime], a[data-session-id]")
            .each((__, pill) => {
              const text = $(pill).text().trim();
              const matches = text.match(SHOWTIME_REGEX);
              if (matches) times.push(...matches);
            });

          if (times.length === 0) {
            const matches = $node.text().match(SHOWTIME_REGEX);
            if (matches) times.push(...matches);
          }

          const cleaned = cleanShowTimes(times);
          if (cleaned.length > 0) {
            const format =
              $node.attr("data-dimension") ||
              $node.find(".dimension-pill, .format").first().text().trim() ||
              undefined;
            const href = $node.find("a[href]").first().attr("href");
            const bookingUrl = href
              ? href.startsWith("http")
                ? href
                : `https://in.bookmyshow.com${href.startsWith("/") ? "" : "/"}${href}`
              : fallbackBookingUrl;

            collected.push({
              movieTitle: title,
              movieKey: normalizeBmsMovieKey(title),
              showDate: fallbackShowDate,
              showTimes: cleaned,
              format,
              bookingUrl,
            });
          }
        }
      );
    }
  } catch (err) {
    console.warn("[BookMyShow parser] Non-fatal parse warning:", err);
    return [];
  }

  return mergeSlots(collected);
}

export interface BmsDirectoryVenueLink {
  name: string;
  normalizedName: string;
  venueUrl: string;
  bmsCode?: string;
}

function normalizeVenueText(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts venue links from BookMyShow's Hyderabad cinemas directory page
 * (`https://in.bookmyshow.com/hyderabad/cinemas`) so generic source_url values
 * can be upgraded to exact venue pages automatically.
 */
export function parseBmsDirectoryLinks(html: string): BmsDirectoryVenueLink[] {
  if (!html || !html.trim()) return [];
  const results: BmsDirectoryVenueLink[] = [];
  const seenUrls = new Set<string>();

  try {
    const $ = cheerio.load(html);
    $("a[href]").each((_, el) => {
      const href = ($(el).attr("href") || "").trim();
      if (!href) return;
      if (
        !href.includes("/buytickets/") &&
        !href.includes("/cinemas/hyderabad/")
      ) {
        return;
      }

      const rawName = $(el).text().replace(/\s+/g, " ").trim();
      if (!rawName || rawName.length < 3) return;

      const fullUrl = href.startsWith("http")
        ? href
        : `https://in.bookmyshow.com${href.startsWith("/") ? "" : "/"}${href}`;

      if (seenUrls.has(fullUrl)) return;
      seenUrls.add(fullUrl);

      const codeMatch =
        fullUrl.match(/cinema-hyd-([A-Z0-9]{3,8})-MT/i) ||
        fullUrl.match(/\/cinemas\/hyderabad\/[^/]+\/([A-Z0-9]{3,8})(?:\/|$)/i);

      results.push({
        name: rawName,
        normalizedName: normalizeVenueText(rawName),
        venueUrl: fullUrl,
        bmsCode: codeMatch?.[1]?.toUpperCase(),
      });
    });
  } catch (err) {
    console.warn("[BookMyShow parser] Directory link parse warning:", err);
  }

  return results;
}
