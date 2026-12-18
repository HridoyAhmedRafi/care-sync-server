import { z } from "zod";
import { differenceInDays, isValidDateString } from "../../utils/dateTime.js";
import { paginationQuerySchema } from "../../utils/pagination.js";
import {
  ANALYTICS_RANGE_PRESETS,
  type AnalyticsRangePreset,
} from "./analytics.interface.js";
import { MAX_ANALYTICS_RANGE_DAYS } from "./analytics.range.js";

const dateOnlyString = z
  .string()
  .trim()
  .refine(
    (value) => isValidDateString(value),
    "Use a valid date (YYYY-MM-DD)",
  );

const rangeFields = {
  range: z.enum(ANALYTICS_RANGE_PRESETS).default("30d"),
  from: dateOnlyString.optional(),
  to: dateOnlyString.optional(),
};

interface RangeInput {
  range: AnalyticsRangePreset;
  from?: string;
  to?: string;
}

function validateRangeInput(
  input: RangeInput,
  ctx: z.RefinementCtx,
): void {
  if (input.range === "custom") {
    if (!input.from) {
      ctx.addIssue({
        code: "custom",
        path: ["from"],
        message: "from is required when range is custom",
      });
    }
    if (!input.to) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: "to is required when range is custom",
      });
    }
    if (input.from && input.to) {
      const span = differenceInDays(input.from, input.to);
      if (span === null) {
        ctx.addIssue({
          code: "custom",
          path: ["from"],
          message: "Use valid dates (YYYY-MM-DD)",
        });
      } else if (span < 0) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: "to must be on or after from",
        });
      } else if (span + 1 > MAX_ANALYTICS_RANGE_DAYS) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: `Date range cannot exceed ${MAX_ANALYTICS_RANGE_DAYS} days`,
        });
      }
    }
    return;
  }

  if (input.from !== undefined || input.to !== undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["range"],
      message: "from and to are only allowed when range is custom",
    });
  }
}

export const analyticsRangeQuerySchema = z
  .object(rangeFields)
  .superRefine(validateRangeInput);

export const adminAnalyticsDoctorsQuerySchema = paginationQuerySchema
  .extend({
    ...rangeFields,
    providerType: z.enum(["all", "doctor", "clinic"]).default("all"),
    verificationStatus: z
      .enum(["all", "pending", "approved", "rejected", "suspended"])
      .default("all"),
  })
  .superRefine(validateRangeInput);

export type AnalyticsRangeQuery = z.infer<typeof analyticsRangeQuerySchema>;
export type AdminAnalyticsDoctorsQuery = z.infer<
  typeof adminAnalyticsDoctorsQuerySchema
>;
