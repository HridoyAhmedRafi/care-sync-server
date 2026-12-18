import Stripe from "stripe";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

export const PAYMENT_CURRENCY = "usd";
export const PAYMENT_WINDOW_MINUTES = 15;
export const PAYMENT_WINDOW_MS = PAYMENT_WINDOW_MINUTES * 60 * 1000;
export const STRIPE_MIN_AMOUNT_CENTS = 50;
export const STRIPE_MAX_AMOUNT_CENTS = 99_999_999;

let stripeClient: Stripe | null = null;

export function isStripeConfigured(): boolean {
  return Boolean(env.STRIPE_SECRET_KEY);
}

export function getStripe(): Stripe {
  if (!env.STRIPE_SECRET_KEY) {
    throw new ApiError(
      503,
      "Online payments are not configured on the server. Please contact support.",
    );
  }
  if (!stripeClient) {
    stripeClient = new Stripe(env.STRIPE_SECRET_KEY);
  }
  return stripeClient;
}

function withSessionIdPlaceholder(value: string): string {
  if (value.includes("{CHECKOUT_SESSION_ID}")) return value;
  return `${value}${value.includes("?") ? "&" : "?"}session_id={CHECKOUT_SESSION_ID}`;
}

export function getStripeCheckoutUrls(): { successUrl: string; cancelUrl: string } {
  const clientUrl = env.CLIENT_URL.split(",")[0]!.trim().replace(/\/+$/, "");
  const successBase = env.STRIPE_SUCCESS_URL ?? `${clientUrl}/payments/success`;
  const cancelBase = env.STRIPE_CANCEL_URL ?? `${clientUrl}/payments/cancel`;
  return {
    successUrl: withSessionIdPlaceholder(successBase.trim()),
    cancelUrl: withSessionIdPlaceholder(cancelBase.trim()),
  };
}

export interface StripeChargeAmount {
  amount: number;
  amountCents: number;
  currency: string;
}

/**
 * Converts the trusted consultation fee (major units) into a Stripe minor-unit
 * amount without silently rounding or converting currency.
 */
export function feeToStripeAmount(fee: number): StripeChargeAmount {
  if (typeof fee !== "number" || !Number.isFinite(fee) || fee <= 0) {
    throw new ApiError(
      400,
      "This appointment has no payable consultation fee configured.",
    );
  }
  if (fee > 1_000_000) {
    throw new ApiError(400, "The consultation fee is too large to charge online.");
  }

  const rawCents = fee * 100;
  const amountCents = Math.round(rawCents);
  if (Math.abs(rawCents - amountCents) > 1e-6) {
    throw new ApiError(
      400,
      "The consultation fee has more than two decimal places and cannot be charged in USD.",
    );
  }
  if (amountCents < STRIPE_MIN_AMOUNT_CENTS) {
    throw new ApiError(
      400,
      "The consultation fee is below Stripe's minimum charge amount for USD.",
    );
  }
  if (amountCents > STRIPE_MAX_AMOUNT_CENTS) {
    throw new ApiError(
      400,
      "The consultation fee exceeds Stripe's maximum charge amount for USD.",
    );
  }

  return { amount: fee, amountCents, currency: PAYMENT_CURRENCY };
}

export function isStripeNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "statusCode" in error &&
    (error as { statusCode?: unknown }).statusCode === 404
  );
}
