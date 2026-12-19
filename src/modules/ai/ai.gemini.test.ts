import assert from "node:assert/strict";
import test from "node:test";
import { env } from "../../config/env.js";
import {
  AiInvalidResponseError,
  AiTimeoutError,
  AiUnavailableError,
} from "./ai.errors.js";
import {
  classifyGeminiError,
  parseGeminiOutputText,
} from "./ai.gemini.js";

function assertNoSecretLeak(error: unknown): void {
  const serialized =
    error instanceof Error
      ? `${error.message} ${error.stack ?? ""}`
      : JSON.stringify(error);
  if (env.GEMINI_API_KEY) {
    assert.equal(serialized.includes(env.GEMINI_API_KEY), false);
  }
  assert.equal(/api[_-]?key/i.test(serialized), false);
}

test("parses valid Gemini structured JSON output", () => {
  const result = parseGeminiOutputText(
    JSON.stringify({
      reply: "Possible causes include tension headache. Consult a clinician if it persists.",
      isEmergency: false,
      recommendedDepartmentSlugs: ["general-medicine", "neurology"],
    }),
  );
  assert.equal(result.isEmergency, false);
  assert.deepEqual(result.recommendedDepartmentSlugs, [
    "general-medicine",
    "neurology",
  ]);
});

test("rejects empty, non-JSON, extra-field and out-of-range Gemini output", () => {
  const invalidOutputs: unknown[] = [
    undefined,
    "",
    "   ",
    "not json",
    JSON.stringify({
      reply: "",
      isEmergency: false,
      recommendedDepartmentSlugs: [],
    }),
    JSON.stringify({
      reply: "Valid text",
      isEmergency: false,
      recommendedDepartmentSlugs: [],
      doctors: [{ name: "Dr. Fabricated" }],
    }),
    JSON.stringify({
      reply: "Valid text",
      isEmergency: "no",
      recommendedDepartmentSlugs: [],
    }),
    JSON.stringify({
      reply: "Valid text",
      isEmergency: false,
      recommendedDepartmentSlugs: ["a", "b", "c", "d"],
    }),
  ];

  for (const output of invalidOutputs) {
    assert.throws(
      () => parseGeminiOutputText(output),
      (error: unknown) => {
        assert.ok(error instanceof AiInvalidResponseError);
        assertNoSecretLeak(error);
        return true;
      },
    );
  }
});

test("classifies timeout failures without leaking provider details", () => {
  const timeoutErrors: unknown[] = [
    Object.assign(new Error("Request timed out: aborted"), {
      name: "APIConnectionTimeoutError",
    }),
    Object.assign(new Error("gateway timeout"), { status: 504 }),
    new AiTimeoutError(),
  ];

  for (const error of timeoutErrors) {
    const mapped = classifyGeminiError(error);
    assert.ok(mapped instanceof AiTimeoutError);
    assert.equal(mapped.message, "AI provider timed out");
    assertNoSecretLeak(mapped);
  }
});

test("classifies upstream failures as unavailable without leaking provider messages", () => {
  const upstreamError = Object.assign(
    new Error("429 rate limit exceeded for model on free tier; api_key=should-not-leak"),
    { status: 429 },
  );
  const mapped = classifyGeminiError(upstreamError);
  assert.ok(mapped instanceof AiUnavailableError);
  assert.equal(mapped.message, "AI provider is unavailable");
  assert.equal(mapped.message.includes("rate limit"), false);
  assertNoSecretLeak(mapped);
});
