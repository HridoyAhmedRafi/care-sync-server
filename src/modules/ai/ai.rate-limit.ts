export const AI_RATE_LIMIT_MAX_REQUESTS = 10;
export const AI_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;

const MAX_TRACKED_USERS = 5000;

const requestBuckets = new Map<string, number[]>();

export interface AiRateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAfterSeconds: number;
  retryAfterSeconds: number;
}

/**
 * In-memory per-authenticated-user sliding-window limiter. It intentionally
 * stores no messages or health data, only request timestamps.
 */
export function consumeAiRateLimit(
  userId: string,
  now = Date.now(),
): AiRateLimitResult {
  const windowStart = now - AI_RATE_LIMIT_WINDOW_MS;
  const existing = requestBuckets.get(userId) ?? [];
  const recent = existing.filter((timestamp) => timestamp > windowStart);

  if (recent.length >= AI_RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0] ?? now;
    const resetAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + AI_RATE_LIMIT_WINDOW_MS - now) / 1000),
    );
    requestBuckets.set(userId, recent);
    return {
      allowed: false,
      limit: AI_RATE_LIMIT_MAX_REQUESTS,
      remaining: 0,
      resetAfterSeconds,
      retryAfterSeconds: resetAfterSeconds,
    };
  }

  recent.push(now);
  requestBuckets.set(userId, recent);

  if (requestBuckets.size > MAX_TRACKED_USERS) {
    for (const [key, timestamps] of requestBuckets) {
      if (!timestamps.some((timestamp) => timestamp > windowStart)) {
        requestBuckets.delete(key);
      }
    }
  }

  const oldest = recent[0] ?? now;
  const resetAfterSeconds = Math.max(
    1,
    Math.ceil((oldest + AI_RATE_LIMIT_WINDOW_MS - now) / 1000),
  );

  return {
    allowed: true,
    limit: AI_RATE_LIMIT_MAX_REQUESTS,
    remaining: Math.max(0, AI_RATE_LIMIT_MAX_REQUESTS - recent.length),
    resetAfterSeconds,
    retryAfterSeconds: resetAfterSeconds,
  };
}
