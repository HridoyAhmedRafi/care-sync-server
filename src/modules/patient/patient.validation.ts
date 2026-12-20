import { z } from "zod";

export const updateMedicalHistorySchema = z
  .object({
    medicalHistory: z
      .union([
        z
          .string()
          .trim()
          .max(2000, "Medical history must be at most 2000 characters"),
        z.null(),
      ])
      .transform((value) =>
        typeof value === "string" && value.length === 0 ? null : value,
      ),
  })
  .strict();
