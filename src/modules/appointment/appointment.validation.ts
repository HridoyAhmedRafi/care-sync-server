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

export const appointmentStatusSchema = z.enum([
  "pending",
  "confirmed",
  "in-progress",
  "completed",
  "cancelled",
  "no-show",
]);

export const appointmentStatusFilterSchema = z
  .enum([
    "pending",
    "confirmed",
    "in-progress",
    "completed",
    "cancelled",
    "no-show",
    "all",
  ])
  .default("all");

export const createAppointmentSchema = z
  .object({
    slotId: objectIdString,
    symptoms: z
      .string({ error: "Symptoms or reason for visit is required." })
      .trim()
      .min(1, "Symptoms or reason for visit is required.")
      .max(1000, "Symptoms must be at most 1000 characters"),
  })
  .strict();

export const cancelAppointmentSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const patientAppointmentListQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(["upcoming", "past", "all"]).default("upcoming"),
  status: appointmentStatusFilterSchema,
});

export const operatorAppointmentListQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(["upcoming", "past", "all"]).default("upcoming"),
  status: appointmentStatusFilterSchema,
  date: dateOnlyString.optional(),
  q: z.string().trim().max(100).optional(),
});

export const operatorAppointmentStatusSchema = z
  .object({
    status: z.enum(["confirmed", "in-progress", "completed", "cancelled", "no-show"]),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export const adminAppointmentListQuerySchema = paginationQuerySchema.extend({
  status: appointmentStatusFilterSchema,
  providerId: objectIdString.optional(),
  provider: z.string().trim().max(100).optional(),
  patientId: objectIdString.optional(),
  patient: z.string().trim().max(100).optional(),
  date: dateOnlyString.optional(),
  q: z.string().trim().max(100).optional(),
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentSchema>;
export type PatientAppointmentListQuery = z.infer<
  typeof patientAppointmentListQuerySchema
>;
export type OperatorAppointmentListQuery = z.infer<
  typeof operatorAppointmentListQuerySchema
>;
export type OperatorAppointmentStatusInput = z.infer<
  typeof operatorAppointmentStatusSchema
>;
export type AdminAppointmentListQuery = z.infer<
  typeof adminAppointmentListQuerySchema
>;
