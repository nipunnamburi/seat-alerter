import { NextRequest, NextResponse } from "next/server";
import { getSiteSettings } from "@/backend/lib/admin/settings";

export async function middleware(_request: NextRequest) {
  try {
    const settings = await getSiteSettings();
    if (settings.maintenance) {
      return NextResponse.json({ error: settings.maintenanceMessage }, {
        status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "300" },
      });
    }
    if (!settings.seatWatch) {
      return NextResponse.json({ error: "Seat Watch is currently unavailable." }, { status: 404 });
    }
    return NextResponse.next();
  } catch {
    return NextResponse.json({ error: "Settings unavailable." }, { status: 503 });
  }
}

// /health and unrelated paths never depend on Redis or maintenance settings.
export const config = { matcher: ["/api/seat-watch/:path*", "/api/cron/poll-seat-watch"] };
