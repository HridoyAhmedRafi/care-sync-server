import {
  addDaysToDateString,
  differenceInDays,
  parseDateParts,
} from "../../utils/dateTime.js";
import type {
  AnalyticsRangeInfo,
  AnalyticsRangePreset,
  TrendGranularity,
} from "./analytics.interface.js";

export const ANALYTICS_TIMEZONE = "UTC" as const;
export const MAX_ANALYTICS_RANGE_DAYS = 366;

export interface ResolvedAnalyticsRange extends AnalyticsRangeInfo {
  fromDate: Date;
  toDateExclusive: Date;
}

export function utcDateString(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function utcStartOfDay(dateString: string): Date {
  const parts = parseDateParts(dateString);
  if (!parts) {
    throw new Error(`Invalid date string: ${dateString}`);
  }
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0));
}

function resolvePresetDates(
  preset: Exclude<AnalyticsRangePreset, "custom">,
  now: Date,
): { from: string; to: string } {
  const today = utcDateString(now);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "7d":
      return { from: addDaysToDateString(today, -6), to: today };
    case "30d":
      return { from: addDaysToDateString(today, -29), to: today };
    case "month": {
      const year = now.getUTCFullYear();
      const monthIndex = now.getUTCMonth();
      const month = String(monthIndex + 1).padStart(2, "0");
      const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
      return { from: `${year}-${month}-01`, to: utcDateString(lastDay) };
    }
    case "year":
      return {
        from: `${now.getUTCFullYear()}-01-01`,
        to: `${now.getUTCFullYear()}-12-31`,
      };
  }
}

function getGranularity(days: number): TrendGranularity {
  return days <= 31 ? "day" : "month";
}

/**
 * Resolves a validated preset or custom range into inclusive UTC calendar
 * dates and a half-open [fromDate, toDateExclusive) timestamp window.
 *
 * Trailing presets (`today`, `7d`, `30d`) end on the current UTC day, while
 * calendar presets (`month`, `year`) cover the full period so upcoming
 * appointments scheduled later in the current month/year are included.
 */
export function resolveAnalyticsRange(
  preset: AnalyticsRangePreset,
  from: string | undefined,
  to: string | undefined,
  now = new Date(),
): ResolvedAnalyticsRange {
  let dates: { from: string; to: string };
  if (preset === "custom") {
    if (!from || !to) {
      throw new Error("Custom range requires both from and to dates.");
    }
    dates = { from, to };
  } else {
    dates = resolvePresetDates(preset, now);
  }

  const span = differenceInDays(dates.from, dates.to);
  if (span === null || span < 0) {
    throw new Error("Invalid analytics date range.");
  }
  const days = span + 1;
  const fromDate = utcStartOfDay(dates.from);
  const toDate = utcStartOfDay(dates.to);
  const toDateExclusive = new Date(
    Date.UTC(
      toDate.getUTCFullYear(),
      toDate.getUTCMonth(),
      toDate.getUTCDate() + 1,
      0,
      0,
      0,
      0,
    ),
  );

  return {
    preset,
    from: dates.from,
    to: dates.to,
    timezone: ANALYTICS_TIMEZONE,
    days,
    granularity: getGranularity(days),
    fromDate,
    toDateExclusive,
  };
}

export function toAnalyticsRangeInfo(
  range: ResolvedAnalyticsRange,
): AnalyticsRangeInfo {
  return {
    preset: range.preset,
    from: range.from,
    to: range.to,
    timezone: range.timezone,
    days: range.days,
    granularity: range.granularity,
  };
}

/** Builds every day or month bucket covered by the range for zero-filled charts. */
export function buildTrendBuckets(
  from: string,
  to: string,
  granularity: TrendGranularity,
): string[] {
  const buckets: string[] = [];
  if (granularity === "day") {
    let current = from;
    while (current <= to) {
      buckets.push(current);
      current = addDaysToDateString(current, 1);
    }
    return buckets;
  }

  const fromParts = parseDateParts(from);
  const toParts = parseDateParts(to);
  if (!fromParts || !toParts) return buckets;
  let year = fromParts.year;
  let month = fromParts.month;
  while (year < toParts.year || (year === toParts.year && month <= toParts.month)) {
    buckets.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return buckets;
}

/**
 * MongoDB aggregation expression that truncates a date field in UTC and
 * formats it as a YYYY-MM-DD or YYYY-MM trend bucket key.
 */
export function trendBucketExpression(
  dateField: string,
  granularity: TrendGranularity,
): Record<string, unknown> {
  return {
    $dateToString: {
      format: granularity === "day" ? "%Y-%m-%d" : "%Y-%m",
      date: {
        $dateTrunc: {
          date: `$${dateField}`,
          unit: granularity,
          timezone: ANALYTICS_TIMEZONE,
        },
      },
    },
  };
}
