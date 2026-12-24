import { Redis } from "@upstash/redis/cloudflare";
const redis = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN })
  : null;
import { defaultSettings, settingsSchema } from "@/shared/admin/settings";

export const SETTINGS_KEY = "site:settings:v1";
export async function getSiteSettings() {
  if (!redis) return defaultSettings;
  const stored = await redis.get(SETTINGS_KEY);
  return stored ? settingsSchema.parse({ ...stored as Record<string, unknown>, bengaluru: false, bookmyshow: false }) : defaultSettings;
}
