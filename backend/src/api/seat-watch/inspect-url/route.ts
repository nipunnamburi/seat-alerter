import { NextRequest, NextResponse } from "next/server";
import { z } from "seat-watch-zod";
import { readBookMyShowLayout } from "@/backend/lib/seat-watch/bookmyshow";
import { inspectShowUrl } from "@/backend/lib/seat-watch/fetcher";
import { parseSeatWatchUrl } from "@/shared/seat-watch/parser";
import { sourcePlatform } from "@/shared/seat-watch/source-url";
import { inspectRenderedBookingPage } from "@/backend/lib/seat-watch/browser-inspector";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  try {
    const input = z.object({url:z.string().max(4096).url().refine(u => !!sourcePlatform(u), "Use an HTTPS District or BookMyShow URL.")}).safeParse(await req.json());
    if (!input.success) return NextResponse.json({error:input.error.issues[0].message},{status:400});
    const url = input.data.url;
    let metadata = parseSeatWatchUrl(url);
    if (metadata.platform === "bookmyshow") {
      try {
        const {layout, screen} = await readBookMyShowLayout(url);
        return NextResponse.json({metadata:{...metadata,screen},layout,fetchNote:"Seat snapshot published by seats.movie."});
      } catch (error) { return NextResponse.json({metadata,layout:null,fetchNote:error instanceof Error ? error.message : "BookMyShow layout unavailable."}); }
    }
    const result = await inspectShowUrl(url, metadata.platform!);
    for (const key of ['movieTitle','language','venueName','showDate','showTimeIst'] as const) {
      if (result[key]) metadata[key] = result[key]!;
    }
    let layout = null;
    let fetchNote = result.error || null;
    if (/seat-layout|seatlayout/i.test(new URL(url).pathname)) {
      try {
        const captured = await inspectRenderedBookingPage(url);
        if (captured) { metadata = captured.metadata; layout = captured.layout; fetchNote = 'Loaded seating positions from the rendered booking page. Confirm any missing show details.'; }
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        fetchNote = message.startsWith('District ') ? message : 'Could not read seating positions from District. Try refreshing the seat map or opening the selected show.';
      }
    }
    return NextResponse.json({metadata, layout, showtimes:result.showtimes, fetchBlocked:result.blocked, fetchNote});
  } catch {
    return NextResponse.json({error:'Could not inspect this booking page.'},{status:500});
  }
}
