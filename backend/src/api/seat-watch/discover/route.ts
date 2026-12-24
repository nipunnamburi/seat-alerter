import { NextRequest, NextResponse } from "next/server";
import { z } from "seat-watch-zod";
import { inspectDistrictMovie, listDistrictMovies } from "@/backend/lib/seat-watch/fetcher";
import { isBookMyShowListingUrl, listBookMyShowMovies, listBookMyShowShows } from "@/backend/lib/seat-watch/bookmyshow";
import { sourcePlatform } from "@/shared/seat-watch/source-url";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    const movies = req.nextUrl.searchParams.get("platform") === "bookmyshow" ? await listBookMyShowMovies() : await listDistrictMovies();
    return NextResponse.json({movies});
  } catch (error) { return NextResponse.json({error:error instanceof Error ? error.message : "Could not load movies."},{status:502}); }
}
export async function POST(req: NextRequest) {
  try {
    const body = z.object({url:z.string().url(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()}).parse(await req.json());
    if (isBookMyShowListingUrl(body.url)) return NextResponse.json(await listBookMyShowShows(body.url,body.date));
    if (sourcePlatform(body.url) !== "district") return NextResponse.json({error:"Unsupported movie listing."},{status:400});
    return NextResponse.json(await inspectDistrictMovie(body.url,body.date));
  } catch (error) { return NextResponse.json({error:error instanceof Error ? error.message : "Could not load shows."},{status:502}); }
}
