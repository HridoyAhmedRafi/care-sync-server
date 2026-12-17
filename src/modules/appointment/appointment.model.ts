import type { Collection } from "mongodb";
import { getDatabase } from "../../config/database.js";
import {
  APPOINTMENT_COLLECTION,
  type AppointmentDocument,
} from "./appointment.interface.js";

export function appointmentsCollection(): Collection<AppointmentDocument> {
  return getDatabase().collection<AppointmentDocument>(APPOINTMENT_COLLECTION);
}
