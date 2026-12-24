import { Redis } from "@upstash/redis";

const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

export const redis: Redis | null =
  redisUrl && redisToken
    ? new Redis({
        url: redisUrl,
        token: redisToken,
      })
    : null;

export const RESEND_DAILY_FREE_LIMIT = 100;
export const GMAIL_SMTP_DAILY_LIMIT = 500;

export function getDailyEmailLimit(): number {
  const hasSmtp = Boolean(
    process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()
  );
  return hasSmtp ? GMAIL_SMTP_DAILY_LIMIT : RESEND_DAILY_FREE_LIMIT;
}

export function getDailyCounterKey(date = new Date()): string {
  const yyyyMmDd = date.toISOString().split("T")[0];
  return `email_daily_count:${yyyyMmDd}`;
}

export function getDistrictHashKey(
  movieSlug: string,
  targetDate: string,
  city?: string
): string {
  if (city && city !== "hyderabad") {
    return `district_hash:${city}:${movieSlug}:${targetDate}`;
  }
  return `district_hash:${movieSlug}:${targetDate}`;
}

export function getAlertSentLockKey(alertId: string): string {
  return `alert_sent:${alertId}`;
}

/**
 * Acquires a 72-hour idempotency lock so Email #2 is never dispatched twice for the same alert.
 * Falls back to true when Redis is not configured in local dev.
 */
export async function acquireAlertSentLock(alertId: string): Promise<boolean> {
  if (!redis) return true;
  const key = getAlertSentLockKey(alertId);
  const result = await redis.set(key, "1", { nx: true, ex: 259200 });
  return result === "OK";
}

export async function canSendDailyEmails(count = 1): Promise<boolean> {
  if (!redis) return true;
  const key = getDailyCounterKey();
  const current = (await redis.get<number>(key)) ?? 0;
  return current + count <= getDailyEmailLimit();
}

export async function incrementDailyEmailCount(count = 1): Promise<number> {
  if (!redis) return 0;
  const key = getDailyCounterKey();
  const next = await redis.incrby(key, count);
  if (next === count) {
    await redis.expire(key, 172800); // 48 hours TTL
  }
  return next;
}
