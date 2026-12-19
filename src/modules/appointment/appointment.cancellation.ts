import type { Filter, ObjectId } from "mongodb";
import type {
  AppointmentDocument,
  AppointmentStatus,
} from "./appointment.interface.js";

export function canPatientCancelAppointment(
  status: AppointmentStatus,
  startAt: Date,
  now: Date,
): boolean {
  return status === "pending" && startAt.getTime() > now.getTime();
}

export function buildPatientCancellationFilter(
  appointmentId: ObjectId,
  patientId: ObjectId,
  now: Date,
): Filter<AppointmentDocument> {
  return {
    _id: appointmentId,
    patientId,
    status: "pending",
    startAt: { $gt: now },
  };
}
