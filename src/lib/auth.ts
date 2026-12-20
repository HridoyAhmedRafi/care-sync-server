import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { APIError, betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { jwt } from "better-auth/plugins";
import type { Db, MongoClient } from "mongodb";
import { z } from "zod";
import { allowedOrigins, env, isGoogleAuthConfigured } from "../config/env.js";
import { getSignupPasswordError } from "../modules/auth/password.validation.js";
import type { AccountType, ApprovalStatus, Role } from "../modules/user/user.interface.js";

const accountTypeSchema = z.enum(["patient", "doctor"]);

const VALID_ROLES: readonly Role[] = ["admin", "operator", "user"];

function isRole(value: unknown): value is Role {
  return typeof value === "string" && (VALID_ROLES as readonly string[]).includes(value);
}

export function createAuth(db: Db, client: MongoClient) {
  return betterAuth({
    appName: "CareSync",
    // In production this is the public frontend origin behind the same-origin
    // auth proxy; locally it remains the local API origin.
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    ...(env.BETTER_AUTH_SECRET ? { secret: env.BETTER_AUTH_SECRET } : {}),
    database: mongodbAdapter(db, { client }),
    trustedOrigins: allowedOrigins,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 6,
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Only enforce the signup password policy on account creation; existing
        // users must still be able to sign in with their current passwords.
        if (ctx.path !== "/sign-up/email") return;
        const body = ctx.body as { password?: unknown } | undefined;
        if (typeof body?.password !== "string") return;
        const message = getSignupPasswordError(body.password);
        if (message) {
          throw new APIError("BAD_REQUEST", { message });
        }
      }),
    },
    socialProviders: isGoogleAuthConfigured
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID as string,
            clientSecret: env.GOOGLE_CLIENT_SECRET as string,
          },
        }
      : undefined,
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["google"],
      },
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "user",
          input: false,
        },
        accountType: {
          type: "string",
          required: false,
          defaultValue: "patient",
          input: true,
        },
        approvalStatus: {
          type: "string",
          required: false,
          defaultValue: "approved",
          input: false,
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const requestedAccountType =
              typeof user.accountType === "string" ? user.accountType : "patient";
            const parsedAccountType = accountTypeSchema.safeParse(requestedAccountType);

            if (!parsedAccountType.success) {
              throw new APIError("BAD_REQUEST", {
                message:
                  "Invalid registration type. Choose either patient or doctor/clinic.",
              });
            }

            const accountType: AccountType = parsedAccountType.data;
            const role: Role = accountType === "doctor" ? "operator" : "user";
            const approvalStatus: ApprovalStatus =
              accountType === "doctor" ? "pending" : "approved";

            // Always derive role and approval state on the server. Any client-supplied
            // role/approval value is ignored here even if a caller sends one.
            return {
              data: {
                ...user,
                accountType,
                role,
                approvalStatus,
              },
            };
          },
        },
        update: {
          before: async (user) => {
            // These fields are server-managed. Strip them from any generic
            // Better Auth profile update so clients cannot escalate privileges.
            const {
              role: _role,
              accountType: _accountType,
              approvalStatus: _approvalStatus,
              ...safeUpdates
            } = user as Record<string, unknown>;
            return { data: safeUpdates };
          },
        },
      },
    },
    plugins: [
      jwt({
        jwt: {
          issuer: env.BETTER_AUTH_URL,
          audience: env.BETTER_AUTH_URL,
          expirationTime: "15m",
          definePayload: ({ user, session }) => ({
            sid: session.id,
            email: user.email,
            name: user.name,
            role: isRole(user.role) ? user.role : "user",
            accountType:
              user.accountType === "doctor" ? "doctor" : ("patient" as AccountType),
            approvalStatus:
              typeof user.approvalStatus === "string"
                ? (user.approvalStatus as ApprovalStatus)
                : ("approved" as ApprovalStatus),
          }),
        },
      }),
    ],
    advanced:
      env.NODE_ENV === "production"
        ? {
            defaultCookieAttributes: {
              httpOnly: true,
              secure: true,
              sameSite: "lax",
            },
          }
        : undefined,
  });
}

export type Auth = ReturnType<typeof createAuth>;
