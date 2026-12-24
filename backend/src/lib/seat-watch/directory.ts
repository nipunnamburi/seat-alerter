import { parseHTML } from 'linkedom';
import type { Platform, TheatreListing } from "@/shared/seat-watch/types";
import { fetchBookingPage, sourcePlatform } from "@/shared/seat-watch/source-url";
import { isBlockedResponse } from './fetcher';

export const HYDERABAD_DIRECTORIES = {
  district: 'https://www.district.in/movies/cinemas-in-hyderabad',
  bookmyshow: 'https://in.bookmyshow.com/hyderabad/cinemas',
};
export function extractTheatreListings(html: string, platform: Platform): TheatreListing[] {
  const { document } = parseHTML(html);
  const listings = new Map<string, TheatreListing>();
  for (const a of document.querySelectorAll('a[href]')) {
    const url = new URL(a.getAttribute('href')!, HYDERABAD_DIRECTORIES[platform]);
    const match = platform === 'district' ? url.pathname.match(/-CD(\d+)$/i) : url.pathname.match(/^\/cinemas\/hyderabad\/[^/]+\/([A-Z0-9]+)$/i);
    if (!match || sourcePlatform(url.href) !== platform) continue;
    const name = (a.querySelector('h2,h3,h4,h5')?.textContent || a.textContent || '').trim().replace(/\s+/g, ' ');
    if (!name) continue;
    listings.set(match[1], { id: `${platform}-${match[1]}`, name, url: url.href, platform });
  }
  return [...listings.values()];
}
export async function loadHyderabadTheatreGuide(): Promise<TheatreListing[]> {
  const url = 'https://www.hyderabadtheatres.com/theaters/';
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: 'follow', cache: 'no-store' });
    if (!res.ok) return [];
    const { document } = parseHTML(await res.text());
    const entries = new Map<string, TheatreListing>();
    for (const a of document.querySelectorAll('a[href]')) {
      let target: URL;
      try { target = new URL(a.getAttribute('href')!, url); } catch { continue; }
      const match = target.pathname.match(/^\/theaters\/([^/]+)\/$/);
      if (target.hostname !== 'www.hyderabadtheatres.com' || !match || match[1] === 'all') continue;
      const card = a.closest('article') || a.closest('li') || a.parentElement?.parentElement || a;
      const name = (card.querySelector('h1,h2,h3,h4,h5')?.textContent || a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim();
      if (!name || name.length > 120) continue;
      const text = card.textContent || '';
      const locality = /\b(Kukatpally|RTC X Roads|Gachibowli|Dilsukhnagar|Miyapur|Balanagar|Uppal|Secunderabad|Khairatabad|Kondapur|Madhapur|Ameerpet|Kokapet)\b/i.exec(text)?.[1] || undefined;
      const count = /\b(\d+)\s+screens?\b/i.exec(text);
      entries.set(match[1], { id: `guide-${match[1]}`, name, url: 'https://www.district.in/movies/cinemas-in-hyderabad', platform: 'district', source: 'hyderabadtheatres', locality, screenCount: count ? Number(count[1]) : null, guideUrl: target.href });
    }
    return [...entries.values()];
  } catch { return []; }
}

export async function loadTheatreDirectory(platform: Platform) {
  const url = HYDERABAD_DIRECTORIES[platform];
  try {
    const res = await fetchBookingPage(url);
    const html = await res.text();
    if (!res.ok || isBlockedResponse(res.status, html)) throw new Error('The platform requires browser access. Open its official directory to choose a theatre and show.');
    const theatres = extractTheatreListings(html, platform);
    return { platform, url, theatres, capturedAt: new Date().toISOString(), note: theatres.length ? 'Listings returned by the public page; availability and completeness depend on the platform.' : 'No theatre links exposed in this page. Use the official directory.' };
  } catch (err) {
    return { platform, url, theatres: [], capturedAt: null, note: err instanceof Error ? err.message : 'Directory unavailable.' };
  }
}
