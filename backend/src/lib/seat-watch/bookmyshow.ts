import { parseHTML } from "linkedom";
import { sourcePlatform } from "@/shared/seat-watch/source-url";
import type { DistrictMovieOption, DistrictShowOption, LayoutSeat, SeatLayout } from "@/shared/seat-watch/types";

const origin = "https://seats.movie";

// Read the data embedded in public rendered pages, using the public page URLs.
// This is an independent source of BookMyShow observations.
async function publicPage(path: string) {
  const url = new URL(path, origin);
  if (url.origin !== origin) throw new Error("Unexpected listing source.");
  const response = await fetch(url, {
    redirect: "error", signal: AbortSignal.timeout(25000), next: { revalidate: 60 },
  });
  if (!response.ok) throw new Error(`seats.movie returned HTTP ${response.status}.`);
  const { document } = parseHTML(await response.text());
  const payload = document.querySelector("#__NUXT_DATA__")?.textContent;
  if (!payload) throw new Error("The public listing does not expose its rendered data.");
  const values = JSON.parse(payload) as unknown[];
  // Nuxt serializes references by index. Only decode the specific displayed
  // catalogue, schedule or seat grid; avoid unrelated reactive state.
  const decode = (index: unknown, depth = 0): any => {
    if (typeof index !== "number" || index < 0) return null;
    if (depth > 24) throw new Error("Unexpected nested listing data.");
    const value = values[index];
    if (Array.isArray(value)) return value.map(item => decode(item, depth + 1));
    if (value && typeof value === "object") return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, decode(item, depth + 1)])
    );
    return value;
  };
  const records = values.flatMap((value, index) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? [{ value: value as Record<string, unknown>, index }] : []
  );
  return { document, records, decode };
}

const dateISO = (value: string) => /^\d{8}$/.test(value) ? `${value.slice(0,4)}-${value.slice(4,6)}-${value.slice(6)}` : null;

export async function listBookMyShowMovies(): Promise<DistrictMovieOption[]> {
  const { document, records, decode } = await publicPage("/hyderabad");
  const movieLinks = new Map([...document.querySelectorAll('a[href^="/hyderabad/movies/"]')].map(link => {
    const href = link.getAttribute("href") || "";
    return [href.match(/-(et\d+)$/i)?.[1].toUpperCase(), href];
  }));
  const movies = new Map<string, DistrictMovieOption>();
  for (const {value,index} of records) {
    if (!("event_code" in value && "title" in value && "sources" in value && "poster_url" in value)) continue;
    const movie = decode(index);
    if (!movie.sources?.includes("bookmyshow")) continue;
    const id = String(movie.codes?.bookmyshow || movie.event_code);
    const path = movieLinks.get(id);
    if (!path || !/^ET\d+$/i.test(id)) continue;
    movies.set(id, {id, title:movie.title, language:movie.languages?.join(", "), url:new URL(path,origin).href, posterUrl:movie.poster_url});
  }
  return [...movies.values()].sort((a,b) => a.title.localeCompare(b.title));
}

export function isBookMyShowListingUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.origin === origin && /^\/hyderabad\/movies\/[a-z0-9-]+-et\d+$/i.test(url.pathname) && !url.username && !url.password;
  } catch { return false; }
}

export async function listBookMyShowShows(raw: string, requestedDate?: string) {
  if (!isBookMyShowListingUrl(raw)) throw new Error("Invalid Hyderabad movie listing.");
  const url = new URL(raw);
  if (requestedDate) url.searchParams.set("date", requestedDate.replace(/-/g,""));
  const { records, decode } = await publicPage(url.pathname + url.search);
  const record = records.find(({value}) => "venues" in value && "date_code" in value && "event_code" in value && "title" in value);
  if (!record) throw new Error("The public movie page has no dated showtimes.");
  const data = decode(record.index);
  const date = dateISO(String(data.date_code));
  if (!date || (requestedDate && date !== requestedDate)) return {shows: [], dates: [], error: "No BookMyShow listings found for this date."};
  const shows: DistrictShowOption[] = [];
  for (const venue of data.venues || []) {
    for (const show of venue.shows || []) {
      if (!show.sources?.includes("bookmyshow") && show.source !== "bookmyshow") continue;
      const bms = show.by_source?.bookmyshow || (show.source === "bookmyshow" ? show : null);
      if (!bms || sourcePlatform(bms.booking_url) !== "bookmyshow") continue;
      const booking = new URL(bms.booking_url);
      const match = booking.pathname.match(/\/seat-layout\/(ET\d+)\/([A-Z0-9]+)\/([A-Za-z0-9_-]+)\/(\d{8})$/i);
      if (!match || dateISO(match[4]) !== date || String(bms.session_id) !== match[3]) continue;
      const format = String(bms.format || show.format || "");
      const [language, screenFormat] = format.split("|")[0].split("•").map(s => s.trim());
      shows.push({
        id: `${match[2]}:${match[3]}`, catalogueCinemaId: venue.codes?.district ? String(venue.codes.district) : undefined, title:data.title, cinemaName:venue.venue_name,
        language:language || undefined, showDate:date, showTimeIst:show.time,
        screen:bms.screen_name || show.screen_name || undefined, screenFormat,
        premiumLabel: [bms.screen_attributes || show.screen_attributes, screenFormat].filter(Boolean).join(" ") || undefined,
        bookingUrl:booking.href,
      });
    }
  }
  return {shows:[...new Map(shows.map(show=>[show.bookingUrl,show])).values()], dates:(data.dates || []).filter((d:any)=>d.available).map((d:any)=>dateISO(d.date_code)).filter(Boolean)};
}

export async function readBookMyShowLayout(bookingUrl: string): Promise<{layout: SeatLayout; screen?: string}> {
  if (sourcePlatform(bookingUrl) !== "bookmyshow") throw new Error("Invalid BookMyShow booking URL.");
  const path = new URL(bookingUrl).pathname.match(/^\/movies\/hyderabad\/seat-layout\/(ET\d+)\/([A-Z0-9]+)\/([A-Za-z0-9_-]+)\/(\d{8})$/i);
  if (!path) throw new Error("BookMyShow exact session is unavailable.");
  const [,event,venue,session,date] = path;
  const {records,decode} = await publicPage(`/hyderabad/show/${venue}/${session}?date=${date}&event=${event}&n=2`);
  const record = records.find(({value}) => "rows" in value && "venue_code" in value && "session_id" in value && "grid_source" in value);
  if (!record) throw new Error("The independent listing did not provide a seat map.");
  const data = decode(record.index);
  const envelope = records.find(({value}) => value.data === record.index && "meta" in value);
  const fetchedAt = envelope ? decode(envelope.value.meta)?.fetched_at : null;
  const capturedAt = new Date(fetchedAt || "");
  if (!Number.isFinite(capturedAt.getTime()) || Date.now() - capturedAt.getTime() > 30 * 60_000 || capturedAt.getTime() > Date.now() + 60_000) {
    throw new Error("The published BookMyShow snapshot is stale or its capture time is unknown.");
  }
  if (String(data.session_id) !== session || data.venue_code !== venue || data.event_code !== event ||
      String(data.show_datetime).slice(0,10) !== dateISO(date) || data.grid_source !== "bookmyshow" || !data.grid_available) {
    throw new Error("The seat map could not be verified for this exact BookMyShow show.");
  }
  const sections = new Map<string,string>((data.areas || []).map((a:any) => [String(a.area_id),String(a.name)]));
  const states: Record<string, LayoutSeat["state"]> = {available:"available",sold:"booked",booked:"booked",held:"held",unavailable:"blocked",blocked:"blocked"};
  const seats: LayoutSeat[] = [];
  const seen = new Set<string>();
  for (const row of data.rows || []) {
    if (row.is_spacer || !/^[A-Z]{1,3}$/i.test(String(row.label))) continue;
    for (const seat of row.seats || []) {
      const state = states[String(seat.status)];
      const section = sections.get(String(seat.area_id));
      const column = Number(seat.column);
      if (!state || !section || !Number.isInteger(column) || column < 1 || column > 999) continue;
      const rowLabel = String(row.label).toUpperCase();
      const id = `${section.toUpperCase().replace(/[^A-Z0-9]+/g,"_")}::${rowLabel}${column}`;
      if (seen.has(id)) throw new Error("Duplicate seat positions in the published grid.");
      seen.add(id);
      seats.push({id,section,row:rowLabel,column,label:typeof seat.label === "string"?seat.label:null,state});
    }
  }
  if (!seats.length || (data.counts?.total && seats.length !== Number(data.counts.total))) throw new Error("The published BookMyShow layout is incomplete.");
  return {layout:{sourceUrl:bookingUrl,capturedAt:capturedAt.toISOString(),seats,provenance:"independent-listing"},screen:data.screen_name || undefined};
}
