import "dotenv/config";
import { z } from "zod";
import {
  connectDatabase,
  disconnectDatabase,
  getMongoClient,
} from "../config/database.js";
import { createAuth } from "../lib/auth.js";
import { signupPasswordSchema } from "../modules/auth/password.validation.js";
import { findUserByEmail, updateUserById } from "../modules/user/user.service.js";

const seedEnvSchema = z.object({
  ADMIN_EMAIL: z.string().trim().email("ADMIN_EMAIL must be a valid email address"),
  ADMIN_PASSWORD: signupPasswordSchema,
  ADMIN_NAME: z.string().trim().min(1).default("CareSync Admin"),
});

async function seedAdmin(): Promise<void> {
  const parsed = seedEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(
      `Invalid admin seed configuration: ${details}. Set ADMIN_EMAIL, ADMIN_PASSWORD, and optionally ADMIN_NAME in .env.`,
    );
  }

  const email = parsed.data.ADMIN_EMAIL.toLowerCase();
  const db = await connectDatabase();
  const auth = createAuth(db, getMongoClient());

  const existing = await findUserByEmail(email);
  if (existing) {
    const existingId =
      typeof existing._id === "string" ? existing._id : existing._id.toHexString();
    await updateUserById(existingId, {
      role: "admin",
      approvalStatus: "approved",
      emailVerified: true,
    });
    console.log("Existing account promoted to admin (password unchanged).");
    return;
  }

  await auth.api.signUpEmail({
    body: {
      name: parsed.data.ADMIN_NAME,
      email,
      password: parsed.data.ADMIN_PASSWORD,
    },
  });

  const created = await findUserByEmail(email);
  if (!created) {
    throw new Error("Admin account creation did not produce a user record.");
  }

  const createdId =
    typeof created._id === "string" ? created._id : created._id.toHexString();
  const updated = await updateUserById(createdId, {
    role: "admin",
    approvalStatus: "approved",
    emailVerified: true,
  });

  if (!updated) {
    throw new Error("Admin account was created but could not be promoted.");
  }

  console.log("Admin account created.");
}

seedAdmin()
  .catch((error) => {
    console.error(
      "Admin seed failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase().catch(() => undefined);
  });
