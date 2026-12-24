import { NextRequest, NextResponse } from "next/server";
import { redis } from "@/backend/lib/redis";
import { getSiteSettings, SETTINGS_KEY } from "@/backend/lib/admin/settings";
import { credentialsMatch, isAdmin, newSessionToken, sameOrigin, sessionKey, SESSION_COOKIE, SESSION_TTL } from "@/backend/lib/admin/auth";
import { settingsSchema } from "@/shared/admin/settings";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: NextRequest) {
  try {
    if (!await isAdmin(request)) return reply({ error: "Sign in to continue." }, 401);
    return reply({ settings: await getSiteSettings() });
  } catch { return reply({ error: "Admin storage is unavailable." }, 503); }
}
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return reply({ error: "Invalid origin." }, 403);
  if (!redis || !process.env.ADMIN_USERNAME || (process.env.ADMIN_PASSWORD?.length ?? 0) < 20)
    return reply({ error: "Configure Redis, ADMIN_USERNAME and an ADMIN_PASSWORD of at least 20 characters." }, 503);
  try {
    // Atomic, shared rate limit also covers deployments behind multiple proxies.
    const window = Math.floor(Date.now() / 900_000);
    const key = `admin:login-attempts:${window}`;
    const attempts = await redis.incr(key);
    await redis.expire(key, 1800);
    if (attempts > 30) return reply({ error: "Too many login attempts. Try again in 15 minutes." }, 429);
    const body = await request.json();
    if (typeof body.username !== "string" || typeof body.password !== "string" ||
        !credentialsMatch(body.username, body.password)) return reply({ error: "Invalid credentials." }, 401);
    const token = newSessionToken();
    await redis.set(sessionKey(token), true, { ex: SESSION_TTL });
    const response = reply({ success: true });
    response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: SESSION_TTL });
    return response;
  } catch { return reply({ error: "Unable to sign in." }, 503); }
}
export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request)) return reply({ error: "Invalid origin." }, 403);
  try {
    if (!await isAdmin(request)) return reply({ error: "Sign in to continue." }, 401);
    const parsed = settingsSchema.safeParse(await request.json());
    if (!parsed.success) return reply({ error: "Invalid settings." }, 400);
    await redis!.set(SETTINGS_KEY, parsed.data);
    return reply({ settings: parsed.data });
  } catch { return reply({ error: "Unable to save settings." }, 503); }
}
export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return reply({ error: "Invalid origin." }, 403);
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    if (token && redis) await redis.del(sessionKey(token));
    const response = reply({ success: true });
    response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
    return response;
  } catch { return reply({ error: "Unable to sign out." }, 503); }
}
