import { readBookingDocument, parseBookingObservation } from "@/shared/seat-watch/capture";
import { sourcePlatform } from "@/shared/seat-watch/source-url";

/** Local, read-only browser inspection. Does not click or reserve seats, solve challenges, or reuse user cookies. */
export async function inspectRenderedBookingPage(url: string) {
  if (process.env.SEAT_WATCH_BROWSER_ENABLED === 'false' || process.env.VERCEL) return null;
  if (!sourcePlatform(url)) throw new Error('Unsupported booking URL.');
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : process.env.PLAYWRIGHT_USE_BUNDLED === 'true' ? {} : {channel:'chrome'}) });
  try {
    const page = await browser.newPage();
    await page.route('**/*', async route => {
      const req = route.request();
      if (req.isNavigationRequest() && req.frame() === page.mainFrame() && !sourcePlatform(req.url())) return route.abort();
      return route.continue();
    });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    const seat = page.locator('[aria-label*="seat,"],[data-seat-id][data-state]').first();
    const closed = page.getByText('Booking is now closed', { exact: false }).first();
    await seat.or(closed).first().waitFor({ timeout: 15000 });
    if (await closed.isVisible()) throw new Error('District says the booking window for this show has closed. Choose another showtime.');

    // District may silently switch to a different session when one is unavailable.
    if (new URL(page.url()).searchParams.get('sessionid') !== new URL(url).searchParams.get('sessionid')) throw new Error('District opened a different show session. Choose another showtime or refresh the listings.');
    return parseBookingObservation(await page.evaluate(readBookingDocument));
  } finally { await browser.close(); }
}
