export const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_24_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

export function parseDateParts(value: string): DateParts | null {
  if (!DATE_ONLY_PATTERN.test(value)) return null;
  const [yearText, monthText, dayText] = value.split("-");
  if (!yearText || !monthText || !dayText) return null;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidDateString(value: string): boolean {
  return parseDateParts(value) !== null;
}

export function timeToMinutes(value: string): number | null {
  if (!TIME_24_PATTERN.test(value)) return null;
  const [hoursText, minutesText] = value.split(":");
  if (!hoursText || !minutesText) return null;
  return Number(hoursText) * 60 + Number(minutesText);
}

export function minutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Builds a Date from a date-only string and minute-of-day using the server's
 * local wall-clock time. Slot times are stored as wall-clock values and shown
 * back to users without timezone conversion.
 */
export function buildLocalDateTime(date: string, minutesOfDay: number): Date {
  const parts = parseDateParts(date);
  if (!parts) {
    throw new Error("Invalid date");
  }
  const result = new Date(0);
  result.setFullYear(parts.year, parts.month - 1, parts.day);
  result.setHours(Math.floor(minutesOfDay / 60), minutesOfDay % 60, 0, 0);
  return result;
}

export function addDaysToDateString(value: string, days: number): string {
  const parts = parseDateParts(value);
  if (!parts) {
    throw new Error("Invalid date");
  }
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function differenceInDays(from: string, to: string): number | null {
  const fromParts = parseDateParts(from);
  const toParts = parseDateParts(to);
  if (!fromParts || !toParts) return null;
  const fromMs = Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day);
  const toMs = Date.UTC(toParts.year, toParts.month - 1, toParts.day);
  return Math.round((toMs - fromMs) / 86_400_000);
}
