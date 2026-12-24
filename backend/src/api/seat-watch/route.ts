import { computeSeatDiff, countSeatStates } from "@/shared/seat-watch/diff";
import { sourcePlatform } from "@/shared/seat-watch/source-url";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/backend/lib/prisma";
import { serializeSeatWatch } from "@/backend/lib/seat-watch/serialize";
import { createSeatWatchSchema } from "@/backend/lib/seat-watch/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const email = req.nextUrl.searchParams.get("email")?.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return NextResponse.json(
      { error: "Provide a valid email query parameter (?email=...)." },
      { status: 400 }
    );
  }

  try {
    const watches = await prisma.seatWatch.findMany({
      where: { email },
      orderBy: { createdAt: "desc" },
      include: {
        snapshots: {
          orderBy: { capturedAt: "desc" },
          take: 1,
          select: {
            totalSeats: true,
            availableCount: true,
            capturedAt: true,
          },
        },
        alertLogs: {
          orderBy: { sentAt: "desc" },
          take: 1,
          select: {
            seatIds: true,
            triggerReason: true,
            sentAt: true,
          },
        },
      },
    });

    return NextResponse.json({
      watches: watches.map(serializeSeatWatch),
    });
  } catch (err) {
    console.error("[GET /api/seat-watch]", err);
    return NextResponse.json(
      { error: "Database error loading watches. Confirm PostgreSQL is running and migrations are pushed." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = createSeatWatchSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid watch payload.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (sourcePlatform(data.sourceUrl) !== data.platform) return NextResponse.json({error:"Platform does not match the booking URL."},{status:400});
    if (data.initialSnapshot && (new Date(data.initialSnapshot.capturedAt).getTime() > Date.now()+60000 || Date.now()-new Date(data.initialSnapshot.capturedAt).getTime()>30*60*1000)) return NextResponse.json({error:"Capture is stale or in the future. Capture the seat map again (within 30 minutes)."},{status:400});
    if (data.targetSeats?.length && (!data.initialSnapshot || data.targetSeats.some(id=>!(id in data.initialSnapshot!.seatStates)))) return NextResponse.json({error:"Selected seats must belong to the captured layout."},{status:400});
    const baseline = data.initialSnapshot ? computeSeatDiff({previousStates:null,previousHistory:null,currentStates:data.initialSnapshot.seatStates,now:new Date(data.initialSnapshot.capturedAt)}) : null;
    const created = await prisma.seatWatch.create({
      data: {
        email: data.email.toLowerCase(),
        platform: data.platform,
        city: data.city,
        sourceUrl: data.sourceUrl,
        movieTitle: data.movieTitle,
        language: data.language || null,
        venueName: data.venueName,
        screen: data.screen || null,
        showDate: data.showDate,
        showTimeIst: data.showTimeIst,
        targetRows: data.targetRows,
        targetSeats: data.targetSeats ?? [],
        seatRange: data.seatRange || null,
        minConsecutive: data.minConsecutive,
        watchHolds: data.watchHolds,
        lastStatus: "WATCHING",
        isActive: true,
        ...(data.initialSnapshot && baseline ? { snapshots: { create: {
          seatStates: data.initialSnapshot.seatStates,
          availableHistory: JSON.parse(JSON.stringify(baseline.updatedHistory)),
          ...countSeatStates(data.initialSnapshot.seatStates),
          capturedAt: new Date(data.initialSnapshot.capturedAt),
        } } } : {}),
      },
      include: {
        snapshots: { take: 1, orderBy: { capturedAt: "desc" } },
        alertLogs: { take: 0 },
      },
    });

    return NextResponse.json(
      { watch: serializeSeatWatch(created) },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/seat-watch]", err);
    return NextResponse.json(
      { error: "Failed to create seat watch. Confirm PostgreSQL is running." },
      { status: 500 }
    );
  }
}
