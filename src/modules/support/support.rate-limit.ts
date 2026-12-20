export const SUPPORT_RATE_LIMIT_MAX_REQUESTS = 5;
export const SUPPORT_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

const MAX_TRACKED_CLIENTS = 5000;

const requestBuckets = new Map<string, number[]>();

export interface SupportRateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAfterSeconds: number;
  retryAfterSeconds: number;
}

/**
 * Best-effort in-memory sliding-window limiter for the public support ticket
 * endpoint. It stores only request timestamps per client key.
 */
export function consumeSupportRateLimit(
  clientKey: string,
  now = Date.now(),
): SupportRateLimitResult {
  const windowStart = now - SUPPORT_RATE_LIMIT_WINDOW_MS;
  const existing = requestBuckets.get(clientKey) ?? [];
  const recent = existing.filter((timestamp) => timestamp > windowStart);

  if (recent.length >= SUPPORT_RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0] ?? now;
    const resetAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + SUPPORT_RATE_LIMIT_WINDOW_MS - now) / 1000),
    );
    requestBuckets.set(clientKey, recent);
    return {
      allowed: false,
      limit: SUPPORT_RATE_LIMIT_MAX_REQUESTS,
      remaining: 0,
      resetAfterSeconds,
      retryAfterSeconds: resetAfterSeconds,
    };
  }

  recent.push(now);
  requestBuckets.set(clientKey, recent);

  if (requestBuckets.size > MAX_TRACKED_CLIENTS) {
    const oldestKey = requestBuckets.keys().next().value;
    if (oldestKey !== undefined) {
      requestBuckets.delete(oldestKey);
    }
  }

  const oldest = recent[0] ?? now;
  const resetAfterSeconds = Math.max(
    1,
    Math.ceil((oldest + SUPPORT_RATE_LIMIT_WINDOW_MS - now) / 1000),
  );

  return {
    allowed: true,
    limit: SUPPORT_RATE_LIMIT_MAX_REQUESTS,
    remaining: SUPPORT_RATE_LIMIT_MAX_REQUESTS - recent.length,
    resetAfterSeconds,
    retryAfterSeconds: 0,
  };
}
