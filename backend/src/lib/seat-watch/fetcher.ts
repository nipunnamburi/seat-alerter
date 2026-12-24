import { inspectRenderedBookingPage } from "./browser-inspector";
import { readBookMyShowLayout } from "./bookmyshow";
import { fetchBookingPage } from "@/shared/seat-watch/source-url";
import { detectLanguage, extractDateFromText, normalizeShowTimeIst } from "@/shared/seat-watch/parser";
import type { DistrictShowtimeOption, Platform, SeatStatesMap, DistrictShowOption, DistrictMovieOption } from "@/shared/seat-watch/types";

export interface FetchInspectionResult {
  blocked: boolean;
  statusCode?: number;
  error?: string;
  showtimes: DistrictShowtimeOption[];
  movieTitle?: string | null;
  language?: string | null;
  venueName?: string | null;
  showDate?: string | null;
  showTimeIst?: string | null;
}

export interface LiveCheckResult {
  status: "OK" | "ERROR_BLOCKED";
  seatStates?: SeatStatesMap;
  capturedAt?: Date;
  error?: string;
  httpStatus?: number;
}

const WAF_SIGNATURES = [
  /cf-browser-verification/i,
  /just a moment\.\.\./i,
  /attention required!\s*\|\s*cloudflare/i,
  /access denied/i,
  /perimeterx/i,
  /datadome/i,
  /captcha/i,
  /verify you are human/i,
  /turnstile/i,
  /akamai/i,
  /incapsula/i,
];

export function isBlockedResponse(status: number, body: string): boolean {
  if (status === 403 || status === 429 || status === 503) return true;
  if (!body) return false;
  const looksHtml = /<!doctype html|<html/i.test(body.slice(0, 600));
  if (!looksHtml) return false;
  const sample = body.slice(0, 8000);
  return WAF_SIGNATURES.some((re) => re.test(sample));
}

function browserLikeHeaders(platform: Platform): Record<string, string> {
  const referer =
    platform === "district"
      ? "https://www.district.in/"
      : "https://in.bookmyshow.com/";
  return {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "en-IN,en-US;q=0.9,en;q=0.8",
    Referer: referer,
    "Cache-Control": "no-cache",
  };
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function isGenericBrandTitle(title: string): boolean {
  return /^(district(\s+by\s+zomato)?|bookmyshow|movies?|seat\s*layout|home)$/i.test(
    title.trim()
  );
}

/**
 * Extract fallback metadata from HTML `<meta property="og:title">`, `<title>`,
 * and `<script type="application/ld+json">` blocks when `__NEXT_DATA__` lacks them.
 */
export function extractHtmlMetaFallback(html: string): {
  movieTitle: string | null;
  language: string | null;
  venueName: string | null;
  showDate: string | null;
  showTimeIst: string | null;
} {
  let movieTitle: string | null = null;
  let language: string | null = null;
  let venueName: string | null = null;
  let showDate: string | null = null;
  let showTimeIst: string | null = null;

  // 1. JSON-LD blocks
  const ldMatches = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const m of ldMatches) {
    try {
      const parsed = JSON.parse(m[1]);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        const obj = item as Record<string, unknown>;
        if (
          !movieTitle &&
          typeof obj.name === "string" &&
          obj.name.trim() &&
          !isGenericBrandTitle(obj.name)
        ) {
          movieTitle = obj.name.trim();
        }
        if (!language && typeof obj.inLanguage === "string" && obj.inLanguage.trim()) {
          language = obj.inLanguage.trim();
        }
        if (
          !venueName &&
          obj.location &&
          typeof obj.location === "object" &&
          typeof (obj.location as Record<string, unknown>).name === "string"
        ) {
          venueName = ((obj.location as Record<string, unknown>).name as string).trim();
        }
        if (typeof obj.startDate === "string") {
          if (!showDate) showDate = extractDateFromText(obj.startDate);
          if (!showTimeIst) showTimeIst = normalizeShowTimeIst(obj.startDate);
        }
      }
    } catch {
      // ignore invalid JSON-LD
    }
  }

  // 2. og:title or <title>
  const ogTitle =
    html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
    html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["']/i)?.[1] ||
    html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];

  if (ogTitle) {
    const cleaned = decodeHtmlEntities(ogTitle)
      .replace(/\s*[|\-–—]\s*(?:District|BookMyShow|Movie Tickets).*$/i, "")
      .replace(/\s*Movie Tickets.*$/i, "")
      .trim();
    if (!movieTitle && !isGenericBrandTitle(cleaned) && cleaned.length >= 2 && cleaned.length <= 120) {
      movieTitle = cleaned;
    }
    if (!language) {
      language = detectLanguage(ogTitle);
    }
  }

  return { movieTitle, language, venueName, showDate, showTimeIst };
}

/**
 * Recursively scan a District `__NEXT_DATA__` payload for cinema/showtime objects
 * matching `{ cinemaInfo.name, showDate, showTimeText, lang, scrnFmt }` and common variants.
 */
export function extractDistrictShowtimesFromNextData(
  nextData: unknown,
  fallbackUrl: string
): {
  showtimes: DistrictShowtimeOption[];
  movieTitle: string | null;
  language: string | null;
  venueName: string | null;
} {
  const showtimes: DistrictShowtimeOption[] = [];
  const seen = new Set<string>();
  let movieTitle: string | null = null;
  let language: string | null = null;
  let venueName: string | null = null;

  const visit = (node: unknown, currentCinema?: { name?: string; locality?: string }) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, currentCinema);
      return;
    }

    const obj = node as Record<string, unknown>;

    // Capture movie title from common keys
    if (!movieTitle) {
      const titleCandidate =
        typeof obj.movieName === "string"
          ? obj.movieName
          : typeof obj.movieTitle === "string"
            ? obj.movieTitle
            : typeof obj.filmName === "string"
              ? obj.filmName
              : null;
      if (titleCandidate && titleCandidate.trim()) {
        movieTitle = titleCandidate.trim();
      }
    }

    // Capture language from common keys
    if (!language) {
      const langCandidate =
        typeof obj.lang === "string"
          ? obj.lang
          : typeof obj.language === "string"
            ? obj.language
            : typeof obj.movieLanguage === "string"
              ? obj.movieLanguage
              : null;
      if (langCandidate && langCandidate.trim()) {
        language = langCandidate.trim();
      }
    }

    // Track cinema context from cinemaInfo or flat keys
    const cinemaInfo = obj.cinemaInfo as Record<string, unknown> | undefined;
    const flatCinemaName =
      typeof obj.cinemaName === "string"
        ? obj.cinemaName.trim()
        : typeof obj.theatreName === "string"
          ? obj.theatreName.trim()
          : typeof obj.venueName === "string"
            ? obj.venueName.trim()
            : undefined;

    const nextCinema = cinemaInfo
      ? {
          name:
            typeof cinemaInfo.name === "string"
              ? cinemaInfo.name.trim()
              : currentCinema?.name,
          locality:
            typeof cinemaInfo.area === "string"
              ? cinemaInfo.area.trim()
              : typeof cinemaInfo.address === "string"
                ? cinemaInfo.address.split(",")[0]?.trim()
                : currentCinema?.locality,
        }
      : flatCinemaName
        ? { name: flatCinemaName, locality: currentCinema?.locality }
        : currentCinema;

    if (!venueName && nextCinema?.name) {
      venueName = nextCinema.name;
    }

    // Detect showtime leaf record
    const showTimeText =
      typeof obj.showTimeText === "string"
        ? obj.showTimeText
        : typeof obj.showTime === "string"
          ? obj.showTime
          : typeof obj.show_time === "string"
            ? obj.show_time
            : typeof obj.sessionTime === "string"
              ? obj.sessionTime
              : typeof obj.timeText === "string"
                ? obj.timeText
                : null;
    const rawDate =
      typeof obj.showDate === "string"
        ? obj.showDate
        : typeof obj.show_date === "string"
          ? obj.show_date
          : typeof obj.sessionDate === "string"
            ? obj.sessionDate
            : typeof obj.date === "string"
              ? obj.date
              : null;

    if (showTimeText && nextCinema?.name) {
      const normalizedTime = normalizeShowTimeIst(showTimeText);
      const normalizedDate = extractDateFromText(rawDate) ?? rawDate?.slice(0, 10) ?? "";
      const lang =
        typeof obj.lang === "string"
          ? obj.lang.trim()
          : typeof obj.language === "string"
            ? obj.language.trim()
            : language ?? undefined;
      const scrnFmt =
        typeof obj.scrnFmt === "string"
          ? obj.scrnFmt.trim()
          : typeof obj.screenFormat === "string"
            ? obj.screenFormat.trim()
            : typeof obj.format === "string"
              ? obj.format.trim()
              : undefined;
      const screen =
        typeof obj.audi === "string"
          ? obj.audi.trim()
          : typeof obj.screenName === "string"
            ? obj.screenName.trim()
            : typeof obj.audiName === "string"
              ? obj.audiName.trim()
              : undefined;

      if (normalizedTime) {
        const key = `${nextCinema.name}|${normalizedDate}|${normalizedTime}|${lang ?? ""}|${scrnFmt ?? ""}`;
        if (!seen.has(key)) {
          seen.add(key);
          const candidate = typeof obj.bookingUrl === "string" ? obj.bookingUrl : null;
          let bookingUrl: string | undefined;
          if (candidate) {
            const resolved = new URL(candidate, fallbackUrl);
            if (resolved.origin === new URL(fallbackUrl).origin && resolved.pathname.includes("seat-layout")) bookingUrl = resolved.href;
          }

          showtimes.push({
            id: `${showtimes.length + 1}`,
            cinemaName: nextCinema.name,
            locality: nextCinema.locality,
            showDate: normalizedDate,
            showTimeIst: normalizedTime,
            language: lang,
            screenFormat: scrnFmt,
            screen,
            bookingUrl,
          });
        }
      }
    }

    for (const value of Object.values(obj)) {
      if (value && typeof value === "object") {
        visit(value, nextCinema);
      }
    }
  };

  visit(nextData);
  return { showtimes: showtimes, movieTitle, language, venueName };
}

/**
 * Inspect a District movie URL to extract selectable theatre/showtime options from `__NEXT_DATA__`
 * plus HTML meta / JSON-LD fallbacks.
 */
export async function inspectShowUrl(
  url: string,
  platform: Platform
): Promise<FetchInspectionResult> {

  try {
    const res = await fetchBookingPage(url);

    const html = await res.text();
    if (isBlockedResponse(res.status, html)) {
      return {
        blocked: true,
        statusCode: res.status,
        error: `District returned HTTP ${res.status} / verification challenge. Confirm showtime manually or use the Bookmarklet / Playwright worker.`,
        showtimes: [],
      };
    }

    if (!res.ok) {
      return {
        blocked: false,
        statusCode: res.status,
        error: `Could not inspect District page (HTTP ${res.status}).`,
        showtimes: [],
      };
    }

    const htmlMeta = extractHtmlMetaFallback(html);
    const match = html.match(
      /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
    );

    if (!match) {
      return {
        blocked: false,
        showtimes: [],
        movieTitle: htmlMeta.movieTitle,
        language: htmlMeta.language,
        venueName: htmlMeta.venueName,
        showDate: htmlMeta.showDate,
        showTimeIst: htmlMeta.showTimeIst,
        error:
          "No __NEXT_DATA__ showtime payload found on this District page. Used HTML metadata where available — confirm theatre and showtime manually.",
      };
    }

    const parsedJson = JSON.parse(match[1]) as Record<string, unknown>;
    const pageName = typeof parsedJson.page === "string" ? parsedJson.page : "";
    const pageProps =
      parsedJson.props &&
      typeof parsedJson.props === "object" &&
      (parsedJson.props as Record<string, unknown>).pageProps &&
      typeof (parsedJson.props as Record<string, unknown>).pageProps === "object"
        ? ((parsedJson.props as Record<string, unknown>).pageProps as Record<string, unknown>)
        : {};

    if (
      parsedJson.nextExport === true &&
      Object.keys(pageProps).length === 0 &&
      pageName.includes("seat-layout")
    ) {
      return {
        blocked: false,
        showtimes: [],
        movieTitle: htmlMeta.movieTitle,
        language: htmlMeta.language,
        venueName: htmlMeta.venueName,
        showDate: htmlMeta.showDate,
        showTimeIst: htmlMeta.showTimeIst,
        error:
          "This seating page loads its details in the browser. Import a browser capture to fill the form and select seats.",
      };
    }

    const extracted = platform === "district" ? extractDistrictShowtimesFromNextData(parsedJson, url) : { showtimes: [], movieTitle: null, language: null, venueName: null };
    return {
      blocked: false,
      showtimes: extracted.showtimes,
      movieTitle: extracted.movieTitle || htmlMeta.movieTitle,
      language: extracted.language || htmlMeta.language,
      venueName: extracted.showtimes.length === 0 ? extracted.venueName || htmlMeta.venueName : null,
      showDate: htmlMeta.showDate,
      showTimeIst: htmlMeta.showTimeIst,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Network error inspecting URL.";
    return {
      blocked: true,
      error: `Server fetch could not reach District (${message}). Use manual fields or the local Playwright worker / Bookmarklet.`,
      showtimes: [],
    };
  }
}

/**
 * Graceful server-side live check fallback.
 */
export async function attemptServerSeatFetch(params: {
  sourceUrl: string;
  platform: Platform;
}): Promise<LiveCheckResult> {
  const { sourceUrl, platform } = params;
  if (platform === "bookmyshow") {
    try {
      const {layout} = await readBookMyShowLayout(sourceUrl);
      return {status:"OK", seatStates:Object.fromEntries(layout.seats.map(seat => [seat.id,seat.state])), capturedAt:new Date(layout.capturedAt)};
    } catch (error) { return {status:"ERROR_BLOCKED", error:error instanceof Error ? error.message : "BookMyShow snapshot unavailable."}; }
  }

  try {
    const captured = await inspectRenderedBookingPage(sourceUrl);
    if (captured) return {
      status: "OK",
      seatStates: Object.fromEntries(captured.layout.seats.map(seat => [seat.id,seat.state])),
      capturedAt: new Date(captured.layout.capturedAt),
    };
    const res = await fetchBookingPage(sourceUrl);

    const body = await res.text();
    if (isBlockedResponse(res.status, body)) {
      return {
        status: "ERROR_BLOCKED",
        httpStatus: res.status,
        error: `District blocked server polling (HTTP ${res.status} / WAF challenge). Open the show tab and use the 1-click Bookmarklet or run npm run worker:watch-seats to push live seat states.`,
      };
    }

    if (!res.ok) {
      return {
        status: "ERROR_BLOCKED",
        httpStatus: res.status,
        error: `Upstream returned HTTP ${res.status}. Push seat snapshots via the local Playwright worker or 1-click Bookmarklet.`,
      };
    }

    return {
      status: "ERROR_BLOCKED",
      httpStatus: res.status,
      error:
        "Seat map renders client-side via authenticated JS APIs. Use the local Playwright worker (scripts/watch-seats.ts) or 1-click Browser Bookmarklet to ingest live seatStates.",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Request failed";
    return {
      status: "ERROR_BLOCKED",
      error: `Server check failed (${msg}). Use the local Playwright worker or Browser Bookmarklet for live seat diffs.`,
    };
  }
}

export async function inspectDistrictMovie(url: string, requestedDate?: string): Promise<{movieTitle:string|null;language:string|null;days:import("@/shared/seat-watch/types").DistrictMovieDay[];shows:DistrictShowOption[];error?:string}> {
  try {
    const res=await fetchBookingPage(url); const html=await res.text();
    if(!res.ok||isBlockedResponse(res.status,html))throw new Error(`District returned HTTP ${res.status} or a verification page.`);
    const match=html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
    if(!match)throw new Error('District movie page did not expose its show schedule.');
    const data=JSON.parse(match[1]).props?.pageProps?.data?.serverState;
    const movies=Object.values(data?.movieSessions||{}) as Record<string,unknown>[];
    if(!movies.length) {
      const movieId = url.match(/-MV(\d+)/i)?.[1];
      if (!movieId) throw new Error('District movie ID was unavailable.');
      const upcoming = await listDistrictUpcomingShows(movieId);
      const fallback = await expandDistrictCinemaSessions(movieId, upcoming, requestedDate);
      const movie = data?.movieData?.[movieId]?.movie || data?.movieData?.[movieId]?.meta?.movie || {};
      return { movieTitle: String(movie.name || '') || fallback[0]?.title || null,
        language: String(movie.primary_language || '') || fallback[0]?.language || null,
        days: [...new Set(fallback.map(show => show.showDate))].sort().map(date => ({date, movies: [], shows: fallback.filter(show => show.showDate === date)})),
        shows: fallback, error: fallback.length ? undefined : 'No sessions are listed for this movie and date in Hyderabad.' };
    }
    const days:import("@/shared/seat-watch/types").DistrictMovieDay[]=[];const shows:DistrictShowOption[]=[];const seen=new Set<string>();
    for(const movie of movies){
      const meta=movie.meta as Record<string,unknown>|undefined;const movieMeta=meta?.movie as Record<string,unknown>|undefined;
      const title=String(movieMeta?.name||'');const language=Array.isArray(movieMeta?.languages)?String(movieMeta!.languages[0]):String(movieMeta?.primary_language||'')||undefined;
      for(const group of (movie.arrangedSessions as Record<string,unknown>[]||[])){
        const cinema=group.data as Record<string,unknown>|undefined;const cinemaName=String(group.entityName||cinema?.name||'');
        for(const raw of (group.sessions as Record<string,unknown>[]||[])){
          const date=extractDateFromText(String(raw.showDate||raw.showTimeISO||''));const time=normalizeShowTimeIst(String(raw.showTimeText||raw.showTimeISO||''));
          if(!date||!time||!title||!cinemaName)continue;
          const key=[date,title,language,cinemaName,time,raw.sid].join('|');if(seen.has(key))continue;seen.add(key);
          const day=days.find(d=>d.date===date)||{date,movies:[]};if(!days.includes(day))days.push(day);
          day.movies.push({id:String(raw.sid||key),title,language,url,code:String(movieMeta?.content_id||'')});
          const frmtid=String(raw.fid||raw.mcd||'');const sid=String(raw.sid||'');const cinemaId=String(raw.cid||'');
          const encSessionId=String(raw.encSessionId||''); if(!encSessionId||!sid||!frmtid||!cinemaId)continue;
          const seatUrl=new URL(`/movies/seat-layout/${frmtid}`,url);seatUrl.searchParams.set('encsessionid',encSessionId.replace(/-[^-]+$/, `-${cinemaId}`));seatUrl.searchParams.set('fromdate',date);seatUrl.searchParams.set('freeseating','false');seatUrl.searchParams.set('fromsessions','');seatUrl.searchParams.set('type','MOVIES');seatUrl.searchParams.set('contentid',String(movieMeta?.content_id||''));seatUrl.searchParams.set('sessionid',sid);
          shows.push({id:String(raw.sid||key),title,language,cinemaName,showDate:date,showTimeIst:time,screen:typeof raw.audi==='string'?raw.audi:undefined,screenFormat:typeof raw.scrnFmt==='string'?raw.scrnFmt:undefined,premiumLabel:typeof raw.premiumLabel==='string'?raw.premiumLabel:undefined,bookingUrl:seatUrl.toString()});
        }
      }
    }
    const first=movies[0].meta as Record<string,unknown>;const film=first.movie as Record<string,unknown>;
    return {movieTitle:String(film.name||'')||null,language:String(film.primary_language||'')||null,days:days.sort((a,b)=>a.date.localeCompare(b.date)),shows:requestedDate ? shows.filter(show => show.showDate === requestedDate) : shows};
  } catch(e){return {movieTitle:null,language:null,days:[],shows:[],error:e instanceof Error?e.message:'Could not inspect District movie page.'};}
}

/** The directory exposes the next public session for each cinema and movie. */
async function listDistrictUpcomingShows(movieId: string): Promise<DistrictShowOption[]> {
  const res = await fetchBookingPage('https://www.district.in/movies/cinemas-in-hyderabad');
  const html = await res.text();
  if (!res.ok || isBlockedResponse(res.status, html)) throw new Error(`District cinema directory returned HTTP ${res.status}.`);
  const match = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) throw new Error('District cinema directory did not include public session data.');
  const rails = JSON.parse(match[1]).props?.pageProps?.data?.serverState?.EDSResponse?.rails;
  const shows: DistrictShowOption[] = [];
  const seen = new Set<string>();
  const walk = (node: unknown, cinema?: Record<string, unknown>): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(item => walk(item, cinema)); return; }
    const item = node as Record<string, unknown>;
    const details = item.ItemDetails as Record<string, unknown> | undefined;
    const currentCinema = (details?.CinemaData as Record<string, unknown> | undefined) || cinema;
    const movie = details?.MovieData as Record<string, unknown> | undefined;
    if (movie && currentCinema && String(movie.movie_id) === movieId) {
      const meta = movie.metadata as Record<string, unknown> | undefined;
      const rawSession = String(meta?.upcoming_session_id || '');
      const sid = rawSession.split('::').pop() || '';
      const timestamp = Number(meta?.upcoming_session_time);
      const cinemaId = String(currentCinema.cinema_id || '');
      const frmtid = String(movie.format_id || '');
      if (sid && cinemaId && frmtid && Number.isFinite(timestamp) && timestamp > 0) {
        const instant = new Date(timestamp * 1000);
        const dateParts = new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(instant);
        const part = (type: string) => dateParts.find(entry => entry.type === type)?.value || '';
        const showDate = `${part('year')}-${part('month')}-${part('day')}`;
        const showTimeIst = new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:true}).format(instant);
        const bookingUrl = new URL(`/movies/seat-layout/${frmtid}`, 'https://www.district.in');
        bookingUrl.searchParams.set('encsessionid', `${cinemaId}-${sid}-obck4s-${cinemaId}`);
        bookingUrl.searchParams.set('fromdate', showDate);
        bookingUrl.searchParams.set('freeseating', 'false'); bookingUrl.searchParams.set('fromsessions', '');
        bookingUrl.searchParams.set('type', 'MOVIES'); bookingUrl.searchParams.set('contentid', movieId); bookingUrl.searchParams.set('sessionid', sid);
        const key = `${cinemaId}:${sid}`;
        if (!seen.has(key)) {seen.add(key); shows.push({id:key,title:String(movie.name || ''),language:Array.isArray(movie.languages)?String(movie.languages[0]):undefined,cinemaName:String(currentCinema.cinema_name || ''),showDate,showTimeIst,bookingUrl:bookingUrl.toString()});}
      }
    }
    Object.values(item).forEach(value => { if (value && typeof value === 'object') walk(value, currentCinema); });
  };
  walk(rails);
  return shows.sort((a,b) => a.showDate.localeCompare(b.showDate) || a.cinemaName.localeCompare(b.cinemaName) || a.showTimeIst.localeCompare(b.showTimeIst));
}

/** Fetch each relevant cinema's public, date-specific show list with bounded concurrency. */
async function expandDistrictCinemaSessions(movieId: string, upcoming: DistrictShowOption[], requestedDate?: string): Promise<DistrictShowOption[]> {
  const tasks = [...new Map(upcoming.map(show => [show.id.split(':')[0], show])).values()];
  const expanded: DistrictShowOption[] = [];
  for (let index = 0; index < tasks.length; index += 8) {
    const batch = await Promise.all(tasks.slice(index, index + 8).map(async fallback => {
      const cinemaId = fallback.id.split(':')[0];
      const date = requestedDate || fallback.showDate;
      try {
        const url = `https://www.district.in/movies/cinema-CD${cinemaId}?fromdate=${date}`;
        const res = await fetchBookingPage(url);
        const html = await res.text();
        if (!res.ok || isBlockedResponse(res.status, html)) return [];
        const match = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
        if (!match) return [];
        const state = JSON.parse(match[1]).props?.pageProps?.data?.serverState;
        const page = state?.[`${cinemaId}${date}`];
        const groups = page?.arrangedSessions;
        if (!Array.isArray(groups)) return [];
        const shows: DistrictShowOption[] = [];
        for (const group of groups) {
          if (String(group.data?.contentId) !== movieId || !Array.isArray(group.sessions)) continue;
          for (const raw of group.sessions) {
            const sid = String(raw.sid || '');
            const frmtid = String(raw.fid || raw.mcd || '');
            const showDate = String(raw.showDate || '');
            const showTimeIst = String(raw.showTimeText || '');
            if (!sid || !frmtid || typeof raw.encSessionId !== 'string' || !raw.encSessionId || !/^\d{4}-\d{2}-\d{2}$/.test(showDate) || !showTimeIst) continue;
            const seatUrl = new URL(`/movies/seat-layout/${frmtid}`, 'https://www.district.in');
            // Cinema-based seat page links use the cinema ID as the final token.
            seatUrl.searchParams.set('encsessionid', raw.encSessionId.replace(/-[^-]+$/, `-${cinemaId}`));
            seatUrl.searchParams.set('fromdate', showDate); seatUrl.searchParams.set('freeseating', 'false');
            seatUrl.searchParams.set('fromsessions', ''); seatUrl.searchParams.set('type', 'MOVIES');
            seatUrl.searchParams.set('contentid', movieId); seatUrl.searchParams.set('sessionid', sid);
            shows.push({id:`${cinemaId}:${sid}`,title:fallback.title,language:String(raw.lang || group.data?.lang || fallback.language || ''),cinemaName:fallback.cinemaName,showDate,showTimeIst,screen:typeof raw.audi === 'string' ? raw.audi : undefined,screenFormat:typeof raw.scrnFmt === 'string' ? raw.scrnFmt : undefined,premiumLabel:typeof raw.premiumLabel === 'string' ? raw.premiumLabel : undefined,bookingUrl:seatUrl.toString()});
          }
        }
        return shows;
      } catch { return []; }
    }));
    batch.forEach(shows => expanded.push(...shows));
  }
  return [...new Map(expanded.map(show => [show.id, show])).values()]
    .sort((a,b) => a.showDate.localeCompare(b.showDate) || a.cinemaName.localeCompare(b.cinemaName) || a.showTimeIst.localeCompare(b.showTimeIst));
}

/** Movies advertised by District's public Hyderabad cinema directory. */
export async function listDistrictMovies(): Promise<DistrictMovieOption[]> {
  const res = await fetchBookingPage('https://www.district.in/movies/cinemas-in-hyderabad');
  const html = await res.text();
  if (!res.ok || isBlockedResponse(res.status, html)) throw new Error(`District movie directory returned HTTP ${res.status}.`);
  const match = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) throw new Error('District movie directory did not include public listing data.');
  const rails = JSON.parse(match[1]).props?.pageProps?.data?.serverState?.EDSResponse?.rails;
  if (!Array.isArray(rails)) throw new Error('District movie directory format changed.');
  const movies = new Map<string, DistrictMovieOption>();
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    const item = node as Record<string, unknown>;
    const details = item.ItemDetails as Record<string, unknown> | undefined;
    const movie = details?.MovieData as Record<string, unknown> | undefined;
    if (movie) {
      const id = String(movie.movie_id || '');
      const title = String(movie.name || '').trim();
      const rawUrl = typeof movie.web_url === 'string' ? movie.web_url : '';
      if (id && title && rawUrl) {
        const url = new URL(rawUrl, 'https://www.district.in');
        if (url.hostname === 'www.district.in' && /^\/movies\/(?!seat-layout\/)/.test(url.pathname)) {
          movies.set(id, { id, title, url: url.toString(), posterUrl: typeof movie.image === 'string' && movie.image.startsWith('https://cdn.district.in/') ? movie.image : undefined, language: Array.isArray(movie.languages) ? movie.languages.map(String).join(', ') : undefined });
        }
      }
    }
    Object.values(item).forEach(walk);
  };
  walk(rails);
  return [...movies.values()].sort((a, b) => a.title.localeCompare(b.title));
}

export async function inspectDistrictCinemas(): Promise<import("@/shared/seat-watch/types").DistrictCinemaShow[]> {
  try {
    const res=await fetchBookingPage('https://www.district.in/movies/cinemas-in-hyderabad');const html=await res.text();
    if(!res.ok||isBlockedResponse(res.status,html))return [];
    const match=html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);if(!match)return [];
    const root=JSON.parse(match[1]);const server=root.props?.pageProps?.data?.serverState;const rails=server?.EDSResponse?.rails||[];
    const result:import("@/shared/seat-watch/types").DistrictCinemaShow[]=[];const seen=new Set<string>();
    const walk=(node:unknown,cinema?:Record<string,unknown>,movie?:Record<string,unknown>)=>{
      if(!node||typeof node!=='object')return;if(Array.isArray(node)){node.forEach(x=>walk(x,cinema,movie));return;}
      const o=node as Record<string,unknown>;const d=o.ItemDetails as Record<string,unknown>|undefined;
      const c=(d?.CinemaData as Record<string,unknown>|undefined)||cinema;const m=(d?.MovieData as Record<string,unknown>|undefined)||movie;
      if(c&&m){const meta=m.metadata as Record<string,unknown>|undefined;const session=meta?.upcoming_session_id;const stamp=Number(meta?.upcoming_session_time);if(typeof session==='string'&&Number.isFinite(stamp)){const date=new Date(stamp*1000);const dateStr=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);const time=normalizeShowTimeIst(date.toISOString());const name=String(c.cinema_name||'');const title=String(m.name||'');const key=[c.cinema_id,m.movie_id].join('|');if(name&&title&&time&&!seen.has(key)){seen.add(key);result.push({id:key,movieTitle:title,language:Array.isArray(m.languages)?String(m.languages[0]):undefined,showDate:dateStr,showTimeIst:time,cinemaName:name,bookingUrl:typeof m.web_url==='string'?m.web_url:undefined});}}}
      Object.values(o).forEach(v=>{if(v&&typeof v==='object')walk(v,c,m)});
    };
    walk(rails);return result;
  }catch{return []}
}
