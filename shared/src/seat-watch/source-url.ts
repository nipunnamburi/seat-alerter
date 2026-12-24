import type { Platform } from './types';

// Only these booking origins may be fetched; redirects are revalidated too.
export function sourcePlatform(raw: string): Platform | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    if (['district.in', 'www.district.in'].includes(url.hostname)) return 'district';
    if (['in.bookmyshow.com', 'www.bookmyshow.com', 'bookmyshow.com'].includes(url.hostname)) return 'bookmyshow';
  } catch { /* invalid URL */ }
  return null;
}

export async function fetchBookingPage(raw: string): Promise<Response> {
  let url = raw;
  for (let i = 0; i < 4; i++) {
    if (!sourcePlatform(url)) throw new Error('Use an HTTPS District or BookMyShow booking URL.');
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12000), cache: 'no-store' });
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      url = new URL(response.headers.get('location')!, url).href;
      continue;
    }
    return response;
  }
  throw new Error('Too many booking-page redirects.');
}
