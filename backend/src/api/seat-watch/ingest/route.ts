import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/backend/lib/prisma";


import { processWatchSnapshot } from "@/backend/lib/seat-watch/service";
import { ingestSeatSnapshotSchema } from "@/backend/lib/seat-watch/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorizedIngest(req: NextRequest): boolean {
  const expected = process.env.SEAT_WATCH_INGEST_TOKEN?.trim();
  if (!expected) {
    return false;
  }
  const headerToken = req.headers.get("x-ingest-token")?.trim();
  const authHeader = req.headers.get("authorization")?.trim();
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : undefined;
  return headerToken === expected || bearerToken === expected;
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, x-ingest-token, Authorization",
    },
  });
}

export async function POST(req: NextRequest) {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, x-ingest-token, Authorization",
  };

  if (!isAuthorizedIngest(req)) {
    return NextResponse.json(
      { error: "Unauthorized. Provide a valid x-ingest-token header matching SEAT_WATCH_INGEST_TOKEN." },
      { status: 401, headers: corsHeaders }
    );
  }

  try {
    const json = await req.json();
    const parsed = ingestSeatSnapshotSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid ingest payload." },
        { status: 400, headers: corsHeaders }
      );
    }

    const payload = parsed.data;
    let watchId = payload.watchId;

    // Match existing watch by sourceUrl + email when watchId isn't supplied
    if (!watchId && payload.sourceUrl && payload.email) {
      const existing = await prisma.seatWatch.findFirst({
        where: {
          email: payload.email.toLowerCase(),
          sourceUrl: payload.sourceUrl,
        },
        orderBy: { createdAt: "desc" },
      });
      watchId = existing?.id;
    }

    if (!watchId) return NextResponse.json({ error: "Create a watch in the app first, then set SEAT_WATCH_ID. Captures never create watches with guessed show details." }, { status: 400, headers: corsHeaders });
    const watch = await prisma.seatWatch.findUnique({ where: { id: watchId } });
    if (!watch) return NextResponse.json({ error: "Watch not found." }, { status: 404, headers: corsHeaders });
    if (!payload.sourceUrl || watch.sourceUrl !== payload.sourceUrl) return NextResponse.json({ error: "Capture URL must exactly match the saved show URL." }, { status: 409, headers: corsHeaders });
    if (!watch.isActive) return NextResponse.json({ error: "Watch is paused." }, { status: 409, headers: corsHeaders });
    if (payload.capturedAt && new Date(payload.capturedAt).getTime() > Date.now() + 60000) return NextResponse.json({ error: "Capture timestamp is in the future." }, { status: 400, headers: corsHeaders });

    const outcome = await processWatchSnapshot({
      watchId,
      seatStates: payload.seatStates,
      capturedAt: payload.capturedAt ? new Date(payload.capturedAt) : new Date(),
    });

    return NextResponse.json(
      {
        ok: true,
        watchId,
        ...outcome,
      },
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("[POST /api/seat-watch/ingest]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to ingest seat snapshot." },
      { status: 500, headers: corsHeaders }
    );
  }
}
