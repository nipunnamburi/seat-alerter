import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { mapPrismaAlertToDTO } from "@/lib/alert-mapper";
import { invalidateDistrictMoviesCache } from "@/lib/fetcher/district-hyderabad";
import { prisma } from "@/lib/prisma";

const authSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().optional(),
    manageToken: z.string().min(1).optional(),
  })
  .refine((data) => Boolean(data.email || data.manageToken), {
    message: "Either email or manageToken is required to close an alert",
  });

async function handleCloseAlert(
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

    const existing = await prisma.alert.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Alert not found" }, { status: 404 });
    }

    const emailMatches =
      parsed.data.email &&
      existing.email.toLowerCase() === parsed.data.email.toLowerCase();
    const tokenMatches =
      parsed.data.manageToken &&
      existing.manageToken === parsed.data.manageToken;

    if (!emailMatches && !tokenMatches) {
      return NextResponse.json(
        { error: "Forbidden: email or token does not match this alert" },
        { status: 403 }
      );
    }

    // Clear any prior CANCELLED row with the same compound key before marking CANCELLED
    await prisma.alert.deleteMany({
      where: {
        id: { not: existing.id },
        email: existing.email,
        movieId: existing.movieId,
        theatreKey: existing.theatreKey,
        targetDate: existing.targetDate,
        status: "CANCELLED",
      },
    });

    const updated = await prisma.alert.update({
      where: { id: existing.id },
      data: { status: "CANCELLED" },
    });

    if (existing.status === "MONITORING") {
      await prisma.cachedMovie.updateMany({
        where: {
          districtSlug: existing.movieId,
          activeAlertCount: { gt: 0 },
        },
        data: { activeAlertCount: { decrement: 1 } },
      });
      await invalidateDistrictMoviesCache();
    }

    return NextResponse.json({
      success: true,
      alert: mapPrismaAlertToDTO(updated),
    });
  } catch (error) {
    console.error("Close alert error:", error);
    return NextResponse.json(
      { error: "Failed to close alert" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return handleCloseAlert(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return handleCloseAlert(request, context);
}
