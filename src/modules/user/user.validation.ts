import { z } from "zod";

const profileImageSchema = z
  .string()
  .trim()
  .url("Enter a valid profile image URL")
  .refine((value) => /^https?:\/\//i.test(value), "Only http(s) URLs are allowed");

function optionalProfileText(max: number, label: string) {
  return z
    .union([
      z
        .string()
        .trim()
        .max(max, `${label} must be at most ${max} characters`),
      z.null(),
    ])
    .optional()
    .transform((value) =>
      typeof value === "string" && value.length === 0 ? null : value,
    );
}

export const updateOwnProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(120, "Name must be at most 120 characters")
      .optional(),
    image: z.union([profileImageSchema, z.null()]).optional(),
    bio: optionalProfileText(500, "Bio"),
    phone: optionalProfileText(40, "Phone number"),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one editable profile field is required",
  });

export type UpdateOwnProfileInput = z.infer<typeof updateOwnProfileSchema>;
