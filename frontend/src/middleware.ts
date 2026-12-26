import { NextRequest, NextResponse } from "next/server";
import { getSiteSettings } from "@/backend/lib/admin/settings";
import { parseCityCode } from "@/shared/lib/cities";

function unavailable(request: NextRequest, message: string, status: number) {
  const headers = { "Cache-Control": "no-store", "Retry-After": "300" };
  if (request.nextUrl.pathname.startsWith("/api/"))
    return NextResponse.json({ error: message }, { status, headers });
  // Escape stored copy before embedding it in HTML.
  const safe = message.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
  return new NextResponse(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${status === 503 ? "Under maintenance" : "Feature unavailable"} | Seat Alerter</title><body style="margin:0;background:#100f0d;color:#eee4d4;font-family:Georgia,serif;display:grid;min-height:100vh;place-items:center"><main style="max-width:540px;padding:32px"><p style="color:#b99a66">Seat Alerter.</p><h1 style="font-weight:400;font-size:48px">${status === 503 ? "Under maintenance" : "Taking an intermission."}</h1><p style="font:16px/1.7 system-ui;color:#bdb5a8">${safe}</p><a href="/" style="color:#d0b17a">Return home</a></main></body></html>`, { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}
export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Liveness must not depend on Redis, feature flags, or maintenance mode.
  if (path === "/health") return NextResponse.next();
  // Recovery access stays available during maintenance.
  if (path === "/admin" || path.startsWith("/admin/") || path === "/api/admin" ||
      path === "/api/site-settings") return NextResponse.next();
  try {
    const settings = await getSiteSettings();
    if (settings.maintenance) return unavailable(request, settings.maintenanceMessage, 503);
    const isBms = path.startsWith("/bookmyshow") || path.startsWith("/api/bms");
    const isDistrict = path === "/" || /^\/api\/(alerts|movies|theatres)(\/|$)/.test(path);
    const cronProvider = path === "/api/cron/check-alerts" ? "district" :
      path === "/api/cron/poll-bookmyshow" ? "bookmyshow" : null;
    if ((!settings.seatWatch && (path.startsWith("/seat-watch") || path.startsWith("/api/seat-watch") || path === "/api/cron/poll-seat-watch" || path === "/watchlist")) ||
        (!settings.ott && (path.startsWith("/watchlist/ott") || path.startsWith("/api/ott"))) ||
        (cronProvider && !Object.values(settings.cities).some(city => city[cronProvider])))
      return unavailable(request, "This feature is currently unavailable.", 404);
    let city = request.nextUrl.searchParams.get("city");
    if (request.method === "POST" && /^\/api\/(alerts|bms\/alerts)$/.test(path)) {
      const body = await request.clone().json().catch(() => null);
      city = body?.city ?? city;
    }
    if ((isDistrict || isBms) && !settings.cities[parseCityCode(city)][isBms ? "bookmyshow" : "district"])
      return unavailable(request, "This platform is currently unavailable in the selected city.", 404);
    return NextResponse.next();
  } catch {
    return unavailable(request, "We’re temporarily unable to load the site. Please try again shortly.", 503);
  }
}
export const config = { matcher: ["/((?!_next/|images/|logo.png|icon.png|favicon.ico|robots.txt|sitemap.xml).*)"] };
