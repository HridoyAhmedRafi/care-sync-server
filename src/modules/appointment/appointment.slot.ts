import { slotsCollection } from "../slot/slot.model.js";
import type { AppointmentDocument } from "./appointment.interface.js";

/**
 * Releases a cancelled appointment's slot only when the slot still belongs to
 * that appointment. Past slots are marked blocked so they never appear available.
 */
export async function releaseSlotForAppointment(
  appointment: AppointmentDocument,
  now: Date,
): Promise<void> {
  const nextStatus =
    appointment.startAt.getTime() > now.getTime() ? "available" : "blocked";
  await slotsCollection().updateOne(
    {
      _id: appointment.slotId,
      appointmentId: appointment._id,
      status: "booked",
    },
    {
      $set: {
        status: nextStatus,
        appointmentId: null,
        updatedAt: now,
      },
    },
  );
}
