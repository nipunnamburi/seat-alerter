import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { mapBmsAlertToDTO } from "@/backend/lib/bms-alert-mapper";
import { prisma } from "@/backend/lib/prisma";
import { invalidateBmsMoviesCache } from "@/backend/lib/providers/bookmyshow/movies";

const authSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().optional(),
    manageToken: z.string().min(1).optional(),
  })
  .refine((data) => Boolean(data.email || data.manageToken), {
    message: "Either email or manageToken is required to close an alert",
  });

async function handleCloseBmsAlert(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const queryEmail = request.nextUrl.searchParams.get("email") ?? undefined;
    const queryToken = request.nextUrl.searchParams.get("token") ?? undefined;

    let bodyData: { email?: string; manageToken?: string } = {};
    try {
      const text = await request.text();
      if (text) {
        bodyData = JSON.parse(text) as { email?: string; manageToken?: string };
      }
    } catch {
      bodyData = {};
    }

    const parsed = authSchema.safeParse({
      email: bodyData.email ?? queryEmail,
      manageToken: bodyData.manageToken ?? queryToken,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Unauthorized" },
        { status: 400 }
      );
    }

    const existing = await prisma.bmsAlert.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Alert not found" }, { status: 404 });
    }

    const tokenMatches =
      parsed.data.manageToken &&
      existing.manageToken === parsed.data.manageToken;

    if (!tokenMatches) {
      return NextResponse.json(
        { error: "Forbidden: valid manageToken is required to cancel this alert" },
        { status: 403 }
      );
    }

    await prisma.bmsAlert.deleteMany({
      where: {
        id: { not: existing.id },
        city: existing.city,
        email: existing.email,
        movieId: existing.movieId,
        theatreKey: existing.theatreKey,
        targetDate: existing.targetDate,
        status: "CANCELLED",
      },
    });

    const updated = await prisma.bmsAlert.update({
      where: { id: existing.id },
      data: { status: "CANCELLED" },
    });

    if (existing.status === "MONITORING") {
      await prisma.bmsCachedMovie.updateMany({
        where: {
          bmsSlug: existing.movieId,
          activeAlertCount: { gt: 0 },
        },
        data: { activeAlertCount: { decrement: 1 } },
      });
      await invalidateBmsMoviesCache();
    }

    return NextResponse.json({
      success: true,
      alert: mapBmsAlertToDTO(updated),
    });
  } catch (error) {
    console.error("Close BookMyShow alert error:", error);
    return NextResponse.json(
      { error: "Failed to close BookMyShow alert" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return handleCloseBmsAlert(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return handleCloseBmsAlert(request, context);
}
