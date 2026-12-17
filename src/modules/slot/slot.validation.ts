import { z } from "zod";
import { paginationQuerySchema } from "../../utils/pagination.js";

const slotDateString = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date (YYYY-MM-DD)");

const slotTimeString = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a valid time (HH:mm)");

const slotInputFields = {
  date: slotDateString,
  startTime: slotTimeString,
  endTime: slotTimeString,
  consultationFee: z
    .number()
    .min(0, "Consultation fee cannot be negative")
    .max(1_000_000, "Consultation fee is too large"),
  mode: z.enum(["in-person", "online"]),
};

function refineTimeRange(
  value: { startTime?: string; endTime?: string },
  ctx: z.RefinementCtx,
) {
  if (
    value.startTime &&
    value.endTime &&
    value.endTime.localeCompare(value.startTime) <= 0
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["endTime"],
      message: "End time must be after start time",
    });
  }
}

export const createSlotSchema = z
  .object(slotInputFields)
  .strict()
  .superRefine(refineTimeRange);

export const createSlotsBulkSchema = z
  .object({
    slots: z
      .array(
        z
          .object(slotInputFields)
          .strict()
          .superRefine(refineTimeRange),
      )
      .min(1, "Add at least one slot")
      .max(200, "At most 200 slots can be created in one batch"),
  })
  .strict();

export const updateSlotSchema = z
  .object({
    date: slotDateString.optional(),
    startTime: slotTimeString.optional(),
    endTime: slotTimeString.optional(),
    consultationFee: slotInputFields.consultationFee.optional(),
    mode: slotInputFields.mode.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required to update the slot",
  });

export const operatorSlotListQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(["upcoming", "previous", "all"]).default("upcoming"),
  status: z.enum(["available", "booked", "blocked", "all"]).default("all"),
  date: slotDateString.optional(),
});

export const publicDoctorSlotsQuerySchema = z
  .object({
    date: slotDateString,
  })
  .strict();

export const publicDoctorAvailabilityQuerySchema = z
  .object({
    from: slotDateString,
    to: slotDateString,
  })
  .strict()
  .refine((value) => value.from.localeCompare(value.to) <= 0, {
    message: "The end date must be on or after the start date",
    path: ["to"],
  });

export type CreateSlotInput = z.infer<typeof createSlotSchema>;
export type CreateSlotsBulkInput = z.infer<typeof createSlotsBulkSchema>;
export type UpdateSlotInput = z.infer<typeof updateSlotSchema>;
export type OperatorSlotListQuery = z.infer<typeof operatorSlotListQuerySchema>;
export type PublicDoctorSlotsQuery = z.infer<typeof publicDoctorSlotsQuerySchema>;
export type PublicDoctorAvailabilityQuery = z.infer<
  typeof publicDoctorAvailabilityQuerySchema
>;
