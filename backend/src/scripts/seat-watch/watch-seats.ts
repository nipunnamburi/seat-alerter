/** Read-only local monitoring. No reservations, checkout, or verification bypass. */
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { readBookingDocument, parseBookingObservation } from '@/shared/seat-watch/capture';
import { sourcePlatform } from '@/shared/seat-watch/source-url';

async function main() {
  const sourceUrl = process.env.SEAT_WATCH_URL || '';
  if (!sourcePlatform(sourceUrl)) throw new Error('Set SEAT_WATCH_URL to an HTTPS District or BookMyShow seat-layout URL.');
  const watchId = process.env.SEAT_WATCH_ID;
  const token = process.env.SEAT_WATCH_INGEST_TOKEN;
  if (watchId && !token) throw new Error('SEAT_WATCH_INGEST_TOKEN is required when monitoring a saved watch.');
  const appUrl = new URL(process.env.SEAT_WATCH_APP_URL || 'http://localhost:4000');
  if (appUrl.protocol !== 'https:' && !['localhost','127.0.0.1','[::1]'].includes(appUrl.hostname)) throw new Error('Use HTTPS for remote ingestion.');
  const interval = Math.max(30000, Number(process.env.SEAT_WATCH_POLL_MS) || 45000);
  if (sourcePlatform(sourceUrl) === "bookmyshow" && watchId) {
    // The app checks the independent published BookMyShow snapshot. Keep the
    // interval above the listing's cache duration to avoid redundant requests.
    console.log("[worker] Monitoring the saved BookMyShow watch through seats.movie snapshots.");
    while (true) {
      try {
        const response = await fetch(new URL(`/api/seat-watch/${encodeURIComponent(watchId)}/check`,appUrl), {method:"POST",signal:AbortSignal.timeout(35000)});
        const result = await response.json();
        console.log("[worker]",result.status || result.error || response.status);
        if (result.status === "EXPIRED" || response.status === 404 || result.watch?.isActive === false) return;
      } catch (error) { console.warn("[worker]",error instanceof Error ? error.message : "Check failed."); }
      await new Promise(resolve => setTimeout(resolve,Math.max(interval,120000)));
    }
  }
  const context = await chromium.launchPersistentContext(path.resolve('.playwright-profile'), {headless:false,channel:'chrome',viewport:{width:1280,height:860}});
  const page = context.pages()[0] || await context.newPage();
  let stopped = false;
  context.on('close',()=>{stopped=true;});
  process.once('SIGINT',()=>{stopped=true;void context.close();});
  await page.goto(sourceUrl,{waitUntil:'domcontentloaded'});
  console.log('[worker] Open the seat layout. Complete verification manually if requested. No seat or checkout buttons are clicked.');
  let first = true;
  while (!stopped) {
    try {
      // Never ingest a different show after manual navigation.
      if (page.url() !== sourceUrl) throw new Error('Page changed. Restart the worker with the exact current show URL.');
      await page.locator('[aria-label*="seat,"],[data-seat-id][data-state]').first().waitFor({timeout:15000});
      const observation = await page.evaluate(readBookingDocument);
      const { layout } = parseBookingObservation(observation);
      if (!watchId) {
        const output = path.resolve('seat-watch-capture.json');
        await writeFile(output,JSON.stringify(observation,null,2));
        console.log(`[worker] Exported ${layout.seats.length} positions to ${output}. Import this file into the app before creating your watch.`);
        await context.close(); return;
      }
      const response = await fetch(new URL('/api/seat-watch/ingest',appUrl),{
        method:'POST',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json','x-ingest-token':token!},
        body:JSON.stringify({watchId,sourceUrl,seatStates:Object.fromEntries(layout.seats.map(s=>[s.id,s.state])),capturedAt:layout.capturedAt}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Ingestion failed (${response.status}).`);
      console.log(`[worker] Captured ${layout.seats.length} positions; ${result.matchedSeats?.length || 0} matched.`);
      first = false;
    } catch (error) {
      console.warn('[worker]',error instanceof Error ? error.message : 'Capture failed.');
    }
    await new Promise(resolve=>setTimeout(resolve,interval));
    // Leave challenges/error screens available for manual recovery.
    if (!stopped && !first && page.url() === sourceUrl) await page.reload({waitUntil:'domcontentloaded'}).catch(()=>{});
  }
}
main().catch(error=>{console.error('[worker]',error.message);process.exitCode=1;});
