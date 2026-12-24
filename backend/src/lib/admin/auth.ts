import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { redis } from "@/backend/lib/redis";

export const SESSION_COOKIE = "seat_admin";
export const SESSION_TTL = 60 * 60 * 8;
export function sessionKey(token: string) {
  return "admin:session:" + createHash("sha256").update(token).digest("hex");
}
export function sameOrigin(request: NextRequest) {
  return request.headers.get("origin") === request.nextUrl.origin;
}
export async function isAdmin(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  return Boolean(redis && token && /^[a-f0-9]{64}$/.test(token) && await redis.get(sessionKey(token)));
}
export function credentialsMatch(username: string, password: string) {
  const expectedUser = process.env.ADMIN_USERNAME;
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!expectedUser || !expectedPassword || expectedPassword.length < 20) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(username), digest(expectedUser)) &&
    timingSafeEqual(digest(password), digest(expectedPassword));
}
export function newSessionToken() { return randomBytes(32).toString("hex"); }
