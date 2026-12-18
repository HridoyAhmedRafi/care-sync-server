import { z } from "zod";
import { isValidDateString } from "../../utils/dateTime.js";
import { paginationQuerySchema } from "../../utils/pagination.js";

const objectIdString = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, "Invalid identifier");

const optionalDateString = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || isValidDateString(value),
    "Use a valid date (YYYY-MM-DD)",
  )
  .optional();

const medicineSchema = z
  .object({
    name: z.string().trim().min(1, "Medicine name is required").max(200),
    dosage: z.string().trim().min(1, "Dosage is required").max(120),
    frequency: z.string().trim().min(1, "Frequency is required").max(120),
    duration: z.string().trim().min(1, "Duration is required").max(120),
    instructions: z.string().trim().max(500).optional().default(""),
  })
  .strict();

export const createPrescriptionSchema = z
  .object({
    diagnosis: z.string().trim().min(1, "Diagnosis is required").max(2000),
    consultationNotes: z.string().trim().max(5000).optional().default(""),
    medicines: z
      .array(medicineSchema)
      .min(1, "Add at least one medicine")
      .max(20, "A prescription can include at most 20 medicines"),
    advice: z.string().trim().max(2000).optional().default(""),
    followUpDate: optionalDateString,
  })
  .strict();

export const patientPrescriptionListQuerySchema = paginationQuerySchema;

export const operatorPrescriptionListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
});

export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;
export type PatientPrescriptionListQuery = z.infer<
  typeof patientPrescriptionListQuerySchema
>;
export type OperatorPrescriptionListQuery = z.infer<
  typeof operatorPrescriptionListQuerySchema
>;
export type PrescriptionMedicineInput = z.infer<typeof medicineSchema>;
