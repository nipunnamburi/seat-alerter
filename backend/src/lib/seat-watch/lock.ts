import { Redis } from "@upstash/redis";

const memoryLocks = new Map<string, number>();

function getRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

/**
 * Acquire a distributed Redis lock (Upstash) with automatic fallback to an
 * in-process lock when Upstash env vars are not configured locally.
 */
export async function withPollingLock<T>(
  lockKey: string,
  ttlSeconds: number,
  fn: () => Promise<T>
): Promise<{ acquired: boolean; result?: T }> {
  const redis = getRedisClient();

  if (redis) {
    const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const setResult = await redis.set(lockKey, token, {
      nx: true,
      ex: ttlSeconds,
    });
    if (!setResult) {
      return { acquired: false };
    }
    try {
      const result = await fn();
      return { acquired: true, result };
    } finally {
      const current = await redis.get<string>(lockKey);
      if (current === token) {
        await redis.del(lockKey);
      }
    }
  }

  // Local single-process fallback
  const now = Date.now();
  const existingExpiry = memoryLocks.get(lockKey);
  if (existingExpiry && existingExpiry > now) {
    return { acquired: false };
  }
  memoryLocks.set(lockKey, now + ttlSeconds * 1000);
  try {
    const result = await fn();
    return { acquired: true, result };
  } finally {
    memoryLocks.delete(lockKey);
  }
}
