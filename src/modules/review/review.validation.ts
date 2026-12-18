import { z } from "zod";
import { paginationQuerySchema } from "../../utils/pagination.js";

const objectIdString = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, "Invalid identifier");

const ratingSchema = z.coerce
  .number()
  .int("Rating must be a whole number")
  .min(1, "Rating must be between 1 and 5")
  .max(5, "Rating must be between 1 and 5");

const commentSchema = z.string().trim().max(2000, "Comment is too long");

export const createReviewSchema = z
  .object({
    appointmentId: objectIdString,
    rating: ratingSchema,
    comment: commentSchema.optional(),
  })
  .strict();

export const updateReviewSchema = z
  .object({
    rating: ratingSchema.optional(),
    comment: commentSchema.optional(),
  })
  .strict()
  .refine((value) => value.rating !== undefined || value.comment !== undefined, {
    message: "Provide a rating or comment to update.",
  });

export const patientReviewListQuerySchema = paginationQuerySchema.extend({
  appointmentId: objectIdString.optional(),
});

export const doctorReviewsQuerySchema = paginationQuerySchema;

export const adminReviewVisibilitySchema = z
  .object({
    isVisible: z.boolean(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const adminReviewListQuerySchema = paginationQuerySchema.extend({
  visibility: z.enum(["all", "visible", "hidden"]).default("all"),
  q: z.string().trim().max(120).optional(),
});

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type UpdateReviewInput = z.infer<typeof updateReviewSchema>;
export type PatientReviewListQuery = z.infer<typeof patientReviewListQuerySchema>;
export type DoctorReviewsQuery = z.infer<typeof doctorReviewsQuerySchema>;
export type AdminReviewVisibilityInput = z.infer<typeof adminReviewVisibilitySchema>;
export type AdminReviewListQuery = z.infer<typeof adminReviewListQuerySchema>;
