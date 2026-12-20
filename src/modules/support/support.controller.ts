import type { Request, Response } from "express";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import { consumeSupportRateLimit } from "./support.rate-limit.js";
import { createSupportTicket } from "./support.service.js";
import { createSupportTicketSchema } from "./support.validation.js";

function getClientKey(req: Request): string {
  // Best-effort client key behind hosting proxies. Falls back to the socket
  // address when no forwarded header is present.
  const forwarded = req.header("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.ip || req.socket.remoteAddress || "anonymous";
}

export async function postSupportTicket(
  req: Request,
  res: Response,
): Promise<void> {
  const rateLimit = consumeSupportRateLimit(getClientKey(req));
  if (!rateLimit.allowed) {
    res.setHeader("Retry-After", String(rateLimit.retryAfterSeconds));
    throw new ApiError(
      429,
      "Too many support requests. Please wait a moment and try again.",
      { details: { retryAfterSeconds: rateLimit.retryAfterSeconds } },
    );
  }

  const input = parseWithSchema(
    createSupportTicketSchema,
    req.body ?? {},
    "Invalid support ticket details.",
  );
  const ticket = await createSupportTicket(input);
  sendSuccess(res, {
    statusCode: 201,
    message: "Support ticket submitted successfully",
    data: { ticket },
  });
}
