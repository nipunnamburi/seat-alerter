import crypto from "crypto";
import * as cheerio from "cheerio";
import {
  ALL_KUKATPALLY_THEATRE_ID,
  KUKATPALLY_20KM_THEATRES,
} from "@/data/hyderabad-theatres";
import type { ShowtimeBadge } from "@/emails/TicketsOpenedEmail";
import { getShowsHashKey, redis } from "@/lib/redis";

export interface FetchedVenueShows {
  theatreId: string;
  theatreName: string;
  showtimes: ShowtimeBadge[];
  bookingUrl: string;
}

export interface ShowtimePollResult {
  movieId: string;
  targetDate: string;
  changed: boolean;
  payloadHash: string;
  venues: FetchedVenueShows[];
}

function slugifyMovie(movieId: string): string {
  return movieId
    .toLowerCase()
    .replace(/^tmdb-/, "")
    .replace(/^custom-/, "");
}

function computeSha256(data: unknown): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(data))
    .digest("hex");
}

function buildSimulatedVenues(
  movieId: string,
  targetDate: string,
  preferredTheatreIds?: string[]
): FetchedVenueShows[] {
  const slug = slugifyMovie(movieId);
  const bookingUrl = `https://in.bookmyshow.com/explore/movies-hyderabad?q=${encodeURIComponent(
    slug
  )}&date=${targetDate.replace(/-/g, "")}`;

  const targetList =
    preferredTheatreIds &&
    preferredTheatreIds.length > 0 &&
    !preferredTheatreIds.includes(ALL_KUKATPALLY_THEATRE_ID) &&
    !preferredTheatreIds.includes("ANY")
      ? KUKATPALLY_20KM_THEATRES.filter((t) =>
          preferredTheatreIds.includes(t.id)
        )
      : KUKATPALLY_20KM_THEATRES.slice(0, 6);

  const selectedVenues =
    targetList.length > 0 ? targetList : KUKATPALLY_20KM_THEATRES.slice(0, 5);

  return selectedVenues.map((venue) => {
    const primaryFormat = venue.formatTags[0] || "DOLBY ATMOS";
    const secondaryFormat = venue.formatTags[1] || primaryFormat;
    return {
      theatreId: venue.id,
      theatreName: venue.name,
      showtimes: [
        { time: "07:15 AM", format: primaryFormat },
        { time: "11:00 AM", format: primaryFormat },
        { time: "02:45 PM", format: secondaryFormat },
        { time: "06:30 PM", format: primaryFormat },
      ],
      bookingUrl,
    };
  });
}

/**
 * Fetches live Hyderabad showtime availability for a unique (movieId, targetDate) pair.
 * Matches venues against the 33-theatre Kukatpally 20 km catalog.
 */
export async function fetchHyderabadShowtimes(
  movieId: string,
  targetDate: string,
  options?: { forceSimulate?: boolean; preferredTheatreIds?: string[] }
): Promise<ShowtimePollResult> {
  const simulateEnabled =
    options?.forceSimulate || process.env.SIMULATE_OPEN === "true";

  let venues: FetchedVenueShows[] = [];

  if (simulateEnabled) {
    venues = buildSimulatedVenues(
      movieId,
      targetDate,
      options?.preferredTheatreIds
    );
  } else {
    const slug = slugifyMovie(movieId);
    const dateCompact = targetDate.replace(/-/g, "");
    const targetUrl = `https://in.bookmyshow.com/buytickets/${slug}-hyderabad/movie-hyd-${slug}-MT/${dateCompact}`;

    try {
      const response = await fetch(targetUrl, {
        method: "GET",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-IN,en;q=0.9",
          Region: "HYD",
        },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });

      if (response.ok) {
        const html = await response.text();
        const $ = cheerio.load(html);

        $("[data-venue-name], .__venue-name, li.list").each((_, el) => {
          const rawName =
            $(el).attr("data-venue-name") ||
            $(el).find(".__venue-name").text().trim() ||
            $(el).find("a.__venue-name").text().trim();

          if (!rawName) return;
          const lowerName = rawName.toLowerCase();

          const matchedVenue = KUKATPALLY_20KM_THEATRES.find((kv) =>
            kv.keywords.some((kw) => lowerName.includes(kw))
          );

          const times: ShowtimeBadge[] = [];
          $(el)
            .find(".showtime-pill, [data-showtime], a.showtime-pill")
            .each((__, timeEl) => {
              const timeText = $(timeEl)
                .text()
                .replace(/\s+/g, " ")
                .trim()
                .match(/\d{1,2}:\d{2}\s*(AM|PM)/i)?.[0];
              if (timeText) {
                const formatAttr =
                  $(timeEl).attr("data-cat-name") ||
                  matchedVenue?.formatTags[0];
                times.push({
                  time: timeText.toUpperCase(),
                  format: formatAttr,
                });
              }
            });

          if (times.length > 0) {
            venues.push({
              theatreId:
                matchedVenue?.id || lowerName.replace(/[^a-z0-9]+/g, "-"),
              theatreName: matchedVenue?.name || rawName,
              showtimes: times,
              bookingUrl: targetUrl,
            });
          }
        });
      }
    } catch {
      venues = [];
    }
  }

  const payloadHash = computeSha256(venues);
  let changed = venues.length > 0;

  if (redis) {
    const hashKey = getShowsHashKey(movieId, targetDate);
    const previousHash = await redis.get<string>(hashKey);
    changed = previousHash !== payloadHash && venues.length > 0;
    if (previousHash !== payloadHash) {
      await redis.set(hashKey, payloadHash, { ex: 86400 });
    }
  }

  return {
    movieId,
    targetDate,
    changed,
    payloadHash,
    venues,
  };
}

/**
 * Matches a user's selected theatreIds (single, multiple, or ALL_KUKATPALLY_20KM)
 * against fetched Hyderabad venues.
 */
export function findMatchingVenueForAlert(
  alertTheatreIds: string[],
  venues: FetchedVenueShows[]
): FetchedVenueShows | null {
  if (venues.length === 0) return null;
  if (
    alertTheatreIds.length === 0 ||
    alertTheatreIds.includes(ALL_KUKATPALLY_THEATRE_ID) ||
    alertTheatreIds.includes("ANY")
  ) {
    return venues[0];
  }
  return venues.find((v) => alertTheatreIds.includes(v.theatreId)) ?? null;
}
