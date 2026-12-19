import { z } from "zod";

const profileImageSchema = z
  .string()
  .trim()
  .url("Enter a valid profile image URL")
  .refine((value) => /^https?:\/\//i.test(value), "Only http(s) URLs are allowed");

export const updateOwnProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(120, "Name must be at most 120 characters")
      .optional(),
    image: z.union([profileImageSchema, z.null()]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one editable profile field is required",
  });

export type UpdateOwnProfileInput = z.infer<typeof updateOwnProfileSchema>;
