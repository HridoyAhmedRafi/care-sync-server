import { z } from "zod";

export const SIGNUP_PASSWORD_MIN_LENGTH = 6;

export const SIGNUP_PASSWORD_RULES_MESSAGE =
  "Password must be at least 6 characters long and include at least one uppercase letter (A-Z) and at least one lowercase letter (a-z).";

/**
 * Validates the signup password policy:
 * - at least 6 characters
 * - at least one uppercase letter (A-Z)
 * - at least one lowercase letter (a-z)
 *
 * Returns the first user-safe validation message, or null when valid.
 */
export function getSignupPasswordError(password: unknown): string | null {
  if (typeof password !== "string" || password.length < SIGNUP_PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${SIGNUP_PASSWORD_MIN_LENGTH} characters long.`;
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must include at least one uppercase letter (A-Z).";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must include at least one lowercase letter (a-z).";
  }
  return null;
}

export function isValidSignupPassword(password: unknown): boolean {
  return getSignupPasswordError(password) === null;
}

export const signupPasswordSchema = z.string().superRefine((value, ctx) => {
  const message = getSignupPasswordError(value);
  if (message) {
    ctx.addIssue({
      code: "custom",
      message,
    });
  }
});
