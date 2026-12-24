import { unstable_cache } from "next/cache";
import { parseHTML } from "linkedom";
import type { OttFeed, OttRelease } from "@/shared/ott/types";

const SOURCE = { name: "Cinebuds", url: "https://cinebuds.com/" };

function sourceUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw, SOURCE.url);
    return url.protocol === "https:" && url.hostname === "cinebuds.com" ? url.href : null;
  } catch { return null; }
}

function isoDate(raw: string | null): string | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const date = new Date(raw + "T12:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === raw ? raw : null;
}

/** Only movie facts explicitly published in Cinebuds' dated release cards. */
export function parseCinebudsReleases(html: string): OttRelease[] {
  const { document } = parseHTML(html);
  const movies = new Map<string, OttRelease>();
  for (const card of document.querySelectorAll(".hx-card[data-lang], .hx-row[data-lang]")) {
    const url = sourceUrl(card.querySelector('a[href*="/movies/"]')?.getAttribute("href") || null);
    const title = card.querySelector(".hx-card__title, .hx-row__title")?.textContent?.trim();
    if (!url || !title) continue;
    const platforms = [...card.querySelectorAll(".cb-badge")].map(node => node.textContent?.trim() || "").filter(Boolean);
    const language = card.querySelector(".hx-lang, .hx-card__lang")?.textContent?.trim()
      || card.getAttribute("data-lang")?.replace(/^./, character => character.toUpperCase()) || "Not listed";
    const image = card.querySelector("img");
    const posterUrl = sourceUrl(image?.getAttribute("data-src") || image?.getAttribute("src") || null);
    const releaseDate = isoDate(card.getAttribute("data-date"));
    const expected = [...card.querySelectorAll("span, small")].some(node => /\bexpected\b|\btentative\b/i.test(node.textContent || ""));
    movies.set(url, {
      id: new URL(url).pathname.replace(/^\/movies\/|\/$/g, ""),
      title, language, platforms, releaseDate, posterUrl, sourceUrl: url,
      dateCertainty: !releaseDate ? "unannounced" : expected ? "expected" : "reported",
    });
  }
  return [...movies.values()];
}

async function fetchOttReleases(): Promise<OttFeed> {
  const response = await fetch(SOURCE.url, {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Accept: "text/html" },
  });
  if (!response.ok) throw new Error("The OTT release source is temporarily unavailable.");
  const releases = parseCinebudsReleases(await response.text());
  if (!releases.length) throw new Error("No release listings were available from the source.");
  return { releases, fetchedAt: new Date().toISOString(), source: SOURCE };
}

export const getOttReleases = unstable_cache(fetchOttReleases, ["cinebuds-ott-releases-v1"], {revalidate:3600});
