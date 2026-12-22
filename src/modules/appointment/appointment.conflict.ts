import type { Filter, ObjectId } from "mongodb";
import type { AppointmentDocument } from "./appointment.interface.js";

export const CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME =
  "uniq_confirmed_appointment_slot";

export const CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE =
  "This time slot is already booked with a confirmed appointment.";

export function buildConfirmedAppointmentConflictFilter(
  providerId: ObjectId,
  date: string,
  startTime: string,
  excludeAppointmentId?: ObjectId,
): Filter<AppointmentDocument> {
  const filter: Filter<AppointmentDocument> = {
    providerId,
    date,
    startTime,
    status: "confirmed",
  };
  if (excludeAppointmentId) {
    filter._id = { $ne: excludeAppointmentId };
  }
  return filter;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

export function isConfirmedAppointmentSlotDuplicateKeyError(
  error: unknown,
): boolean {
  if (!isDuplicateKeyError(error)) return false;

  const record = error as {
    message?: unknown;
    errmsg?: unknown;
    keyPattern?: unknown;
  };
  const text = [record.message, record.errmsg]
    .filter((value): value is string => typeof value === "string")
    .join(" ");
  if (text.includes(CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME)) {
    return true;
  }

  const keyPattern = record.keyPattern;
  if (keyPattern && typeof keyPattern === "object") {
    const keys = Object.keys(keyPattern as Record<string, unknown>);
    if (
      keys.length === 3 &&
      keys.includes("providerId") &&
      keys.includes("date") &&
      keys.includes("startTime")
    ) {
      return true;
    }
  }

  return false;
}
