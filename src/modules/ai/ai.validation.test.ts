import assert from "node:assert/strict";
import test from "node:test";
import {
  AI_MAX_HISTORY_MESSAGES,
  AI_MAX_MESSAGE_LENGTH,
  healthAssistantRequestSchema,
} from "./ai.validation.js";

test("accepts valid messages with limited history", () => {
  const result = healthAssistantRequestSchema.safeParse({
    message: "  I have a mild headache.  ",
    history: [
      { role: "user", content: "Hello" },
      { role: "assistant", content: "How can I help?" },
    ],
  });
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.message, "I have a mild headache.");
  }
});

test("rejects empty, oversized, extra-field and excessive-history payloads", () => {
  assert.equal(
    healthAssistantRequestSchema.safeParse({ message: "   " }).success,
    false,
  );
  assert.equal(
    healthAssistantRequestSchema.safeParse({
      message: "a".repeat(AI_MAX_MESSAGE_LENGTH + 1),
    }).success,
    false,
  );
  assert.equal(
    healthAssistantRequestSchema.safeParse({
      message: "Hello",
      role: "admin",
    }).success,
    false,
  );
  assert.equal(
    healthAssistantRequestSchema.safeParse({
      message: "Hello",
      history: Array.from({ length: AI_MAX_HISTORY_MESSAGES + 1 }, () => ({
        role: "user",
        content: "Hi",
      })),
    }).success,
    false,
  );
  assert.equal(
    healthAssistantRequestSchema.safeParse({
      message: "Hello",
      history: [
        { role: "user", content: "a".repeat(1000) },
        { role: "assistant", content: "b".repeat(1000) },
        { role: "user", content: "c".repeat(1000) },
        { role: "assistant", content: "d".repeat(1000) },
        { role: "user", content: "e" },
      ],
    }).success,
    false,
  );
});
