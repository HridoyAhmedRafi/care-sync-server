import { z } from "zod";

export const listOperatorsQuerySchema = z.object({
  status: z.enum(["pending", "approved", "rejected", "all"]).default("pending"),
});

export const adminUserRoleSchema = z.enum(["admin", "operator", "user"]);

export const listUsersQuerySchema = z.object({
  role: z.enum(["admin", "operator", "user", "all"]).default("all"),
});

export const updateUserRoleSchema = z
  .object({
    role: adminUserRoleSchema,
  })
  .strict();
