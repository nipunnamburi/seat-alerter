import { NextResponse } from "next/server";
import { getSiteSettings } from "@/backend/lib/admin/settings";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    return NextResponse.json(await getSiteSettings(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Settings unavailable." }, { status: 503 });
  }
}
