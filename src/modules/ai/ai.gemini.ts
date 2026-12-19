import { GoogleGenAI } from "@google/genai";
import { env, isGeminiConfigured } from "../../config/env.js";
import {
  AiInvalidResponseError,
  AiNotConfiguredError,
  AiTimeoutError,
  AiUnavailableError,
} from "./ai.errors.js";
import type {
  AiGenerationInput,
  AiGenerationResult,
} from "./ai.interface.js";
import { buildSystemInstruction } from "./ai.safety.js";
import { geminiHealthResponseSchema } from "./ai.validation.js";

const GEMINI_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string" },
    isEmergency: { type: "boolean" },
    recommendedDepartmentSlugs: {
      type: "array",
      items: { type: "string" },
      maxItems: 3,
    },
  },
  required: ["reply", "isEmergency", "recommendedDepartmentSlugs"],
};

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new AiNotConfiguredError();
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  }
  return geminiClient;
}

type InteractionStep =
  | {
      type: "user_input";
      content: Array<{ type: "text"; text: string }>;
    }
  | {
      type: "model_output";
      content: Array<{ type: "text"; text: string }>;
    };

function buildInteractionSteps(input: AiGenerationInput): InteractionStep[] {
  const steps: InteractionStep[] = [];
  for (const item of input.history) {
    steps.push({
      type: item.role === "user" ? "user_input" : "model_output",
      content: [{ type: "text", text: item.content }],
    });
  }
  steps.push({
    type: "user_input",
    content: [{ type: "text", text: input.message }],
  });
  return steps;
}

function getErrorStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const candidate = error as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
  };
  for (const value of [candidate.status, candidate.statusCode, candidate.code]) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
  }
  return undefined;
}

function isTimeoutError(error: unknown): boolean {
  const status = getErrorStatus(error);
  if (status === 408 || status === 504) return true;
  if (error instanceof Error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return true;
    }
    if (
      error.name === "ContinuationInterruptedError" ||
      /timed?\s*out|timeout|aborted/i.test(error.message)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Validates raw model output text against the strict health response schema.
 * Anything malformed, empty or containing extra fields is rejected.
 */
export function parseGeminiOutputText(outputText: unknown): AiGenerationResult {
  if (typeof outputText !== "string" || outputText.trim().length === 0) {
    throw new AiInvalidResponseError();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(outputText);
  } catch {
    throw new AiInvalidResponseError();
  }

  const validated = geminiHealthResponseSchema.safeParse(parsed);
  if (!validated.success) {
    throw new AiInvalidResponseError();
  }

  return validated.data;
}

/**
 * Maps SDK/provider failures to safe internal categories. Provider messages
 * are intentionally discarded so they can never reach clients or logs.
 */
export function classifyGeminiError(
  error: unknown,
): AiTimeoutError | AiUnavailableError {
  if (isTimeoutError(error)) {
    return new AiTimeoutError();
  }
  return new AiUnavailableError();
}

/**
 * Calls Gemini through the official Google GenAI SDK Interactions API.
 * All failures are normalized to safe internal error categories.
 */
export async function generateGeminiHealthResponse(
  input: AiGenerationInput,
): Promise<AiGenerationResult> {
  if (!isGeminiConfigured) {
    throw new AiNotConfiguredError();
  }

  const client = getGeminiClient();
  let outputText: string | undefined;

  try {
    const interaction = await client.interactions.create(
      {
        model: env.GEMINI_MODEL,
        system_instruction: buildSystemInstruction(input.departments),
        input: buildInteractionSteps(input),
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: GEMINI_RESPONSE_SCHEMA,
        },
        generation_config: {
          max_output_tokens: 1200,
          thinking_level: "low",
        },
      },
      {
        timeout_ms: input.timeoutMs,
        retries: { strategy: "none" },
      },
    );
    outputText = interaction.output_text;
  } catch (error) {
    throw classifyGeminiError(error);
  }

  return parseGeminiOutputText(outputText);
}
