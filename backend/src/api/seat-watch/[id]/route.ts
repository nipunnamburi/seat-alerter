import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/backend/lib/prisma";
import { serializeSeatWatch } from "@/backend/lib/seat-watch/serialize";
import { updateSeatWatchSchema } from "@/backend/lib/seat-watch/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const json = await req.json();
    const parsed = updateSeatWatchSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update payload." },
        { status: 400 }
      );
    }

    const existing = await prisma.seatWatch.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Watch not found." }, { status: 404 });
    }

    if (existing.email.toLowerCase() !== parsed.data.email.toLowerCase()) {
      return NextResponse.json(
        { error: "Email does not match this seat watch." },
        { status: 403 }
      );
    }

    const nextIsActive =
      parsed.data.isActive !== undefined
        ? parsed.data.isActive
        : existing.isActive;
    const nextStatus =
      parsed.data.lastStatus !== undefined
        ? parsed.data.lastStatus
        : parsed.data.isActive === false
          ? "PAUSED"
          : parsed.data.isActive === true && existing.lastStatus === "PAUSED"
            ? "WATCHING"
            : existing.lastStatus;

    const updated = await prisma.seatWatch.update({
      where: { id },
      data: {
        isActive: nextIsActive,
        ...(parsed.data.targetSeats !== undefined ? { targetSeats: parsed.data.targetSeats } : {}),
        lastStatus: nextStatus,
        ...(parsed.data.targetRows !== undefined
          ? { targetRows: parsed.data.targetRows }
          : {}),
        ...(parsed.data.seatRange !== undefined
          ? { seatRange: parsed.data.seatRange || null }
          : {}),
        ...(parsed.data.minConsecutive !== undefined
          ? { minConsecutive: parsed.data.minConsecutive }
          : {}),
        ...(parsed.data.watchHolds !== undefined
          ? { watchHolds: parsed.data.watchHolds }
          : {}),
        ...(parsed.data.screen !== undefined
          ? { screen: parsed.data.screen || null }
          : {}),
        ...(parsed.data.showDate !== undefined
          ? { showDate: parsed.data.showDate }
          : {}),
        ...(parsed.data.showTimeIst !== undefined
          ? { showTimeIst: parsed.data.showTimeIst }
          : {}),
      },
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

    return NextResponse.json({ watch: serializeSeatWatch(updated) });
  } catch (err) {
    console.error("[PATCH /api/seat-watch/[id]]", err);
    return NextResponse.json(
      { error: "Failed to update seat watch." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const emailParam = req.nextUrl.searchParams.get("email")?.trim().toLowerCase();
    let email = emailParam;

    if (!email) {
      try {
        const body = (await req.json()) as { email?: string };
        email = body?.email?.trim().toLowerCase();
      } catch {
        // body optional if query param provided
      }
    }

    if (!email) {
      return NextResponse.json(
        { error: "Matching email is required to delete a watch." },
        { status: 400 }
      );
    }

    const existing = await prisma.seatWatch.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Watch not found." }, { status: 404 });
    }

    if (existing.email.toLowerCase() !== email) {
      return NextResponse.json(
        { error: "Email does not match this seat watch." },
        { status: 403 }
      );
    }

    await prisma.seatWatch.delete({ where: { id } });
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("[DELETE /api/seat-watch/[id]]", err);
    return NextResponse.json(
      { error: "Failed to delete seat watch." },
      { status: 500 }
    );
  }
}
