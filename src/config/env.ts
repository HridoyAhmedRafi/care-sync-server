import "dotenv/config";
import { z } from "zod";

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional(),
);

const urlWithoutTrailingSlash = z
  .string()
  .trim()
  .url()
  .transform((value) => value.replace(/\/+$/, ""));

function parseOrigins(value: string): string[] {
  return value
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    CLIENT_URL: z.string().trim().min(1).default("http://localhost:3000"),
    MONGODB_URI: optionalNonEmptyString,
    DB_NAME: z.string().trim().min(1).default("care-sync-db"),
    BETTER_AUTH_URL: urlWithoutTrailingSlash.default("http://localhost:5000"),
    BETTER_AUTH_SECRET: optionalNonEmptyString,
    GOOGLE_CLIENT_ID: optionalNonEmptyString,
    GOOGLE_CLIENT_SECRET: optionalNonEmptyString,
    IMGBB_API_KEY: optionalNonEmptyString,
    STRIPE_SECRET_KEY: optionalNonEmptyString,
    STRIPE_WEBHOOK_SECRET: optionalNonEmptyString,
    STRIPE_PUBLISHABLE_KEY: optionalNonEmptyString,
    STRIPE_SUCCESS_URL: optionalNonEmptyString,
    STRIPE_CANCEL_URL: optionalNonEmptyString,
    ADMIN_EMAIL: optionalNonEmptyString,
    ADMIN_PASSWORD: optionalNonEmptyString,
    ADMIN_NAME: optionalNonEmptyString,
    GEMINI_API_KEY: optionalNonEmptyString,
    GEMINI_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && !env.MONGODB_URI) {
      ctx.addIssue({
        code: "custom",
        path: ["MONGODB_URI"],
        message: "MONGODB_URI is required in production",
      });
    }

    if (env.NODE_ENV === "production" && !env.BETTER_AUTH_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_SECRET"],
        message: "BETTER_AUTH_SECRET is required in production",
      });
    }

    if (env.NODE_ENV === "production") {
      if (!env.BETTER_AUTH_URL.startsWith("https://")) {
        ctx.addIssue({
          code: "custom",
          path: ["BETTER_AUTH_URL"],
          message: "BETTER_AUTH_URL must use HTTPS in production",
        });
      }

      if (!parseOrigins(env.CLIENT_URL).includes(env.BETTER_AUTH_URL)) {
        ctx.addIssue({
          code: "custom",
          path: ["BETTER_AUTH_URL"],
          message:
            "BETTER_AUTH_URL must match an allowed CLIENT_URL origin in production",
        });
      }
    }

    const hasGoogleId = Boolean(env.GOOGLE_CLIENT_ID);
    const hasGoogleSecret = Boolean(env.GOOGLE_CLIENT_SECRET);
    if (hasGoogleId !== hasGoogleSecret) {
      ctx.addIssue({
        code: "custom",
        path: [hasGoogleId ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID"],
        message: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together",
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

function loadEnv(): AppEnv {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return parsed.data;
}

export const env = loadEnv();

export const allowedOrigins = parseOrigins(env.CLIENT_URL);

export const isGoogleAuthConfigured = Boolean(
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET,
);

export const isStripeConfigured = Boolean(env.STRIPE_SECRET_KEY);

export const isStripeWebhookConfigured = Boolean(
  env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET,
);

export const isGeminiConfigured = Boolean(env.GEMINI_API_KEY);
