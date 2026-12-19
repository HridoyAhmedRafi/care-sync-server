import assert from "node:assert/strict";
import test from "node:test";
import {
  AI_RATE_LIMIT_MAX_REQUESTS,
  AI_RATE_LIMIT_WINDOW_MS,
  consumeAiRateLimit,
} from "./ai.rate-limit.js";

test("rate limits per authenticated user with a sliding window", () => {
  const userId = `rate-test-${Date.now()}-${Math.random()}`;
  const otherUserId = `${userId}-other`;
  const now = 1_700_000_000_000;

  for (let index = 0; index < AI_RATE_LIMIT_MAX_REQUESTS; index += 1) {
    const result = consumeAiRateLimit(userId, now + index);
    assert.equal(result.allowed, true);
    assert.equal(result.limit, AI_RATE_LIMIT_MAX_REQUESTS);
    assert.equal(result.remaining, AI_RATE_LIMIT_MAX_REQUESTS - index - 1);
    assert.ok(result.resetAfterSeconds >= 1);
  }

  const denied = consumeAiRateLimit(
    userId,
    now + AI_RATE_LIMIT_MAX_REQUESTS,
  );
  assert.equal(denied.allowed, false);
  assert.equal(denied.remaining, 0);
  assert.ok(denied.retryAfterSeconds >= 1);
  assert.equal(denied.retryAfterSeconds, denied.resetAfterSeconds);

  const otherUser = consumeAiRateLimit(otherUserId, now);
  assert.equal(otherUser.allowed, true);
  assert.equal(otherUser.remaining, AI_RATE_LIMIT_MAX_REQUESTS - 1);

  const afterWindow = consumeAiRateLimit(
    userId,
    now + AI_RATE_LIMIT_MAX_REQUESTS + AI_RATE_LIMIT_WINDOW_MS,
  );
  assert.equal(afterWindow.allowed, true);
  assert.equal(afterWindow.remaining, AI_RATE_LIMIT_MAX_REQUESTS - 1);
});
