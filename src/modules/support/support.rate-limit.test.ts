import assert from "node:assert/strict";
import test from "node:test";
import {
  SUPPORT_RATE_LIMIT_MAX_REQUESTS,
  SUPPORT_RATE_LIMIT_WINDOW_MS,
  consumeSupportRateLimit,
} from "./support.rate-limit.js";

test("rate limits public support ticket submissions per client", () => {
  const clientKey = `support-rate-test-${Date.now()}-${Math.random()}`;
  const now = 1_700_000_000_000;

  for (let index = 0; index < SUPPORT_RATE_LIMIT_MAX_REQUESTS; index += 1) {
    const result = consumeSupportRateLimit(clientKey, now + index);
    assert.equal(result.allowed, true);
    assert.equal(result.remaining, SUPPORT_RATE_LIMIT_MAX_REQUESTS - index - 1);
  }

  const denied = consumeSupportRateLimit(
    clientKey,
    now + SUPPORT_RATE_LIMIT_MAX_REQUESTS,
  );
  assert.equal(denied.allowed, false);
  assert.equal(denied.remaining, 0);
  assert.ok(denied.retryAfterSeconds >= 1);

  const afterWindow = consumeSupportRateLimit(
    clientKey,
    now + SUPPORT_RATE_LIMIT_WINDOW_MS + SUPPORT_RATE_LIMIT_MAX_REQUESTS + 1,
  );
  assert.equal(afterWindow.allowed, true);
});
