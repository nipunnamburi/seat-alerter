import { getCityConfig, type CityCode } from "@/shared/lib/cities";
import {
  parseBmsDirectoryLinks,
  parseBmsVenueHtml,
  type BmsDirectoryVenueLink,
} from "@/backend/lib/providers/bookmyshow/parser";
import type {
  BmsFetchResult,
  BmsTheatreRecord,
} from "@/backend/lib/providers/bookmyshow/types";
import { isScraperApiPaused, isScraperApiUrl } from "@/backend/lib/scraper-api";

const BMS_BASE_URL = "https://in.bookmyshow.com";
const BMS_REFERER_URL = `${BMS_BASE_URL}/hyderabad/cinemas`;
const DIRECT_TIMEOUT_MS = 8000;
const PROXY_TIMEOUT_MS = 16000;
const MAX_TRANSIENT_RETRIES = 2;

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "en-IN,en-US;q=0.9,en;q=0.8",
  Referer: BMS_REFERER_URL,
  "Cache-Control": "no-cache",
  Pragma: "no-cache",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "same-origin",
};

const BLOCK_MARKERS = [
  "cf-browser-verification",
  "cf-challenge",
  "attention required! | cloudflare",
  "just a moment...",
  "verify you are human",
  "g-recaptcha",
  "hcaptcha",
  "px-captcha",
  "perimeterx",
  "access denied",
  "enable javascript and cookies to continue",
  "sorry, you have been blocked",
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitterMs(min: number, max: number): number {
  return Math.floor(min + Math.random() * (max - min));
}

export function detectBlockedResponse(
  httpStatus: number,
  body: string
): { blocked: boolean; reason?: string } {
  if (httpStatus === 403 || httpStatus === 429) {
    return {
      blocked: true,
      reason: `BookMyShow returned HTTP ${httpStatus}`,
    };
  }

  const lower = body.slice(0, 12000).toLowerCase();
  for (const marker of BLOCK_MARKERS) {
    if (lower.includes(marker)) {
      return {
        blocked: true,
        reason: `WAF / challenge marker detected (${marker})`,
      };
    }
  }

  return { blocked: false };
}

function buildTargetUrl(
  theatre: BmsTheatreRecord,
  showDateYYYYMMDD: string,
  bmsCitySlug: string = "hyderabad"
): string {
  const refererUrl = `${BMS_BASE_URL}/${bmsCitySlug}/cinemas`;
  const cityCode = bmsCitySlug === "bangalore" ? "bang" : "hyd";
  if (theatre.sourceUrl && theatre.sourceUrl.includes("/buytickets/")) {
    if (/\/\d{8}(?:[/?#]|$)/.test(theatre.sourceUrl)) {
      return theatre.sourceUrl.replace(/\/\d{8}(?=[/?#]|$)/, `/${showDateYYYYMMDD}`);
    }
    return `${theatre.sourceUrl.replace(/\/+$/, "")}/${showDateYYYYMMDD}`;
  }
  if (
    theatre.sourceUrl &&
    theatre.sourceUrl !== refererUrl &&
    theatre.sourceUrl !== BMS_REFERER_URL &&
    theatre.sourceUrl.startsWith("http")
  ) {
    return theatre.sourceUrl;
  }
  return `${BMS_BASE_URL}/buytickets/${encodeURIComponent(
    theatre.bmsVenueCode
  )}/cinema-${cityCode}-${encodeURIComponent(theatre.bmsVenueCode)}-MT/${showDateYYYYMMDD}`;
}

export async function performBmsFetch(targetUrl: string): Promise<Response> {
  const rawProxyUrl = process.env.BMS_SCRAPER_PROXY_URL?.trim();
  const proxyUrl =
    isScraperApiPaused() && isScraperApiUrl(rawProxyUrl)
      ? undefined
      : rawProxyUrl;

  if (proxyUrl) {
    if (proxyUrl.includes("{url}")) {
      const proxiedTarget = proxyUrl.replace(
        /\{url\}/g,
        encodeURIComponent(targetUrl)
      );
      return fetch(proxiedTarget, {
        signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
        cache: "no-store",
      });
    }

    const isHttpForwardProxy = /^https?:\/\/[^/?]+(:\d+)?\/?$/i.test(proxyUrl);
    if (!isHttpForwardProxy && (proxyUrl.includes("?") || proxyUrl.endsWith("="))) {
      const proxiedTarget = `${proxyUrl}${encodeURIComponent(targetUrl)}`;
      return fetch(proxiedTarget, {
        signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
        cache: "no-store",
      });
    }

    // Forward HTTP/HTTPS proxy via undici ProxyAgent when available
    try {
      const undici = (await import("undici")) as unknown as {
        ProxyAgent: new (uri: string) => unknown;
      };
      const dispatcher = new undici.ProxyAgent(proxyUrl);
      return fetch(targetUrl, {
        headers: BROWSER_HEADERS,
        signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
        cache: "no-store",
        // @ts-expect-error Node fetch accepts undici dispatcher
        dispatcher,
      });
    } catch {
      // Fallback if undici is unavailable
      return fetch(targetUrl, {
        headers: BROWSER_HEADERS,
        signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
        cache: "no-store",
      });
    }
  }

  return fetch(targetUrl, {
    headers: BROWSER_HEADERS,
    signal: AbortSignal.timeout(DIRECT_TIMEOUT_MS),
    cache: "no-store",
  });
}

export async function fetchBmsShowsForTheatre(
  theatre: BmsTheatreRecord,
  showDateISO?: string,
  city?: CityCode | string
): Promise<BmsFetchResult> {
  const bmsCitySlug = getCityConfig(city ?? theatre.city).bmsCitySlug;
  const resolvedDateISO =
    showDateISO && /^\d{4}-\d{2}-\d{2}$/.test(showDateISO)
      ? showDateISO
      : new Date().toISOString().slice(0, 10);
  const compactDate = resolvedDateISO.replace(/-/g, "");
  const targetUrl = buildTargetUrl(theatre, compactDate, bmsCitySlug);

  let lastErrorReason = "Unknown fetch error";
  let lastHttpStatus: number | undefined;

  for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt++) {
    try {
      const response = await performBmsFetch(targetUrl);
      lastHttpStatus = response.status;
      const body = await response.text();

      const blockCheck = detectBlockedResponse(response.status, body);
      if (blockCheck.blocked) {
        return {
          status: "blocked",
          httpStatus: response.status,
          reason: blockCheck.reason || `Blocked with HTTP ${response.status}`,
        };
      }

      if (!response.ok) {
        lastErrorReason = `HTTP ${response.status}`;
        if (response.status >= 500 && attempt < MAX_TRANSIENT_RETRIES) {
          await sleep(jitterMs(250, 650));
          continue;
        }
        return {
          status: "error",
          httpStatus: response.status,
          reason: lastErrorReason,
        };
      }

      const shows = parseBmsVenueHtml(body, resolvedDateISO, targetUrl);
      return {
        status: "ok",
        shows,
      };
    } catch (err) {
      lastErrorReason =
        err instanceof Error ? err.message : "Transient network error";
      if (attempt < MAX_TRANSIENT_RETRIES) {
        await sleep(jitterMs(250, 650));
        continue;
      }
    }
  }

  return {
    status: "error",
    httpStatus: lastHttpStatus,
    reason: lastErrorReason,
  };
}

export async function fetchBmsHyderabadDirectory(
  city?: CityCode | string
): Promise<
  | { status: "ok"; venues: BmsDirectoryVenueLink[] }
  | { status: "blocked"; httpStatus: number; reason: string }
  | { status: "error"; httpStatus?: number; reason: string }
> {
  const bmsCitySlug = getCityConfig(city).bmsCitySlug;
  const directoryUrl = `${BMS_BASE_URL}/${bmsCitySlug}/cinemas`;
  try {
    const response = await performBmsFetch(directoryUrl);
    const body = await response.text();
    const blockCheck = detectBlockedResponse(response.status, body);
    if (blockCheck.blocked) {
      return {
        status: "blocked",
        httpStatus: response.status,
        reason: blockCheck.reason || `Blocked with HTTP ${response.status}`,
      };
    }
    if (!response.ok) {
      return {
        status: "error",
        httpStatus: response.status,
        reason: `HTTP ${response.status}`,
      };
    }
    return {
      status: "ok",
      venues: parseBmsDirectoryLinks(body),
    };
  } catch (err) {
    return {
      status: "error",
      reason: err instanceof Error ? err.message : "Failed to fetch BMS directory",
    };
  }
}
