import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const deleteBodySchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email address is required"),
});

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return NextResponse.json(
        { error: "Invalid subscription ID" },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const parsed = deleteBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Email is required to close alert" },
        { status: 400 }
      );
    }

    const existing = await prisma.bmsWatchSubscription.findFirst({
      where: {
        id,
        email: parsed.data.email,
        isActive: true,
      },
      select: { id: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "BookMyShow alert not found for this email" },
        { status: 404 }
      );
    }

    await prisma.bmsWatchSubscription.update({
      where: { id: existing.id },
      data: { isActive: false },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/bms/alerts/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to close BookMyShow alert" },
      { status: 500 }
    );
  }
}
