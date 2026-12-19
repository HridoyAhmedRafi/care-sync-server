import type { Request, Response } from "express";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import { consumeAiRateLimit } from "./ai.rate-limit.js";
import { detectEmergency, sanitizePlainText } from "./ai.safety.js";
import { askHealthAssistant } from "./ai.service.js";
import { healthAssistantRequestSchema } from "./ai.validation.js";

function getAuthUserId(req: Request): string {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }
  return req.authUser.id;
}

export async function postHealthAssistant(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getAuthUserId(req);

  const input = parseWithSchema(
    healthAssistantRequestSchema,
    req.body ?? {},
    "Invalid request. Check your message and try again.",
  );

  // Deterministic emergencies skip rate-limit consumption and never call
  // Gemini, so urgent guidance is always returned immediately.
  if (!detectEmergency(sanitizePlainText(input.message))) {
    const rateLimit = consumeAiRateLimit(userId);

    res.setHeader("RateLimit-Limit", String(rateLimit.limit));
    res.setHeader("RateLimit-Remaining", String(rateLimit.remaining));
    res.setHeader("RateLimit-Reset", String(rateLimit.resetAfterSeconds));

    if (!rateLimit.allowed) {
      res.setHeader("Retry-After", String(rateLimit.retryAfterSeconds));
      throw new ApiError(
        429,
        "You have reached the AI Health Assistant rate limit. Please try again later.",
      );
    }
  }

  const data = await askHealthAssistant(input);
  sendSuccess(res, {
    message: "Health assistant response generated",
    data,
  });
}
