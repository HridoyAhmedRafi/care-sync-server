import type { Request, Response } from "express";
import type Stripe from "stripe";
import { env, isStripeWebhookConfigured } from "../../config/env.js";
import { getStripe } from "../../lib/stripe.js";
import { ApiError } from "../../utils/ApiError.js";
import {
  handleStripeEvent,
  recordStripeEvent,
  removeStripeEventRecord,
} from "./payment.service.js";

export async function stripeWebhookHandler(
  req: Request,
  res: Response,
): Promise<void> {
  if (!isStripeWebhookConfigured) {
    throw new ApiError(503, "Stripe webhook is not configured on the server.");
  }

  const signature = req.headers["stripe-signature"];
  if (typeof signature !== "string" || signature.trim().length === 0) {
    throw new ApiError(400, "Missing Stripe webhook signature.");
  }

  const rawBody = Buffer.isBuffer(req.body) ? req.body : null;
  if (!rawBody || rawBody.length === 0) {
    throw new ApiError(400, "Invalid Stripe webhook payload.");
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(
      rawBody,
      signature,
      env.STRIPE_WEBHOOK_SECRET as string,
    );
  } catch {
    throw new ApiError(400, "Invalid Stripe webhook signature.");
  }

  const isNewEvent = await recordStripeEvent(event);
  if (!isNewEvent) {
    res.status(200).json({ received: true, duplicate: true });
    return;
  }

  try {
    await handleStripeEvent(event);
  } catch (error) {
    // Allow Stripe to retry the delivery if processing failed.
    await removeStripeEventRecord(event.id);
    console.error(
      "[payments] Stripe webhook processing failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    throw new ApiError(500, "Stripe webhook processing failed.");
  }

  res.status(200).json({ received: true });
}
