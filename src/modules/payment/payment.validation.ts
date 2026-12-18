import { z } from "zod";
import { paginationQuerySchema } from "../../utils/pagination.js";

const objectIdString = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, "Invalid identifier");

const dateOnlyString = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date (YYYY-MM-DD)");

export const paymentStatusFilterSchema = z
  .enum(["unpaid", "paid", "failed", "expired", "all"])
  .default("all");

export const createCheckoutSessionSchema = z
  .object({
    appointmentId: objectIdString,
  })
  .strict();

export const patientTransactionListQuerySchema = paginationQuerySchema.extend({
  status: paymentStatusFilterSchema,
  appointmentId: objectIdString.optional(),
});

export const adminTransactionListQuerySchema = paginationQuerySchema.extend({
  status: paymentStatusFilterSchema,
  q: z.string().trim().max(120).optional(),
  from: dateOnlyString.optional(),
  to: dateOnlyString.optional(),
  appointmentId: objectIdString.optional(),
  patientId: objectIdString.optional(),
  providerId: objectIdString.optional(),
});

export const checkoutSessionIdSchema = z
  .string()
  .trim()
  .min(5, "Invalid checkout session identifier")
  .max(255, "Invalid checkout session identifier")
  .regex(/^[A-Za-z0-9_]+$/, "Invalid checkout session identifier");

export type PatientTransactionListQuery = z.infer<
  typeof patientTransactionListQuerySchema
>;
export type AdminTransactionListQuery = z.infer<
  typeof adminTransactionListQuerySchema
>;
