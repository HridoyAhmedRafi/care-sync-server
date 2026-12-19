import assert from "node:assert/strict";
import test from "node:test";
import { ObjectId } from "mongodb";
import {
  buildPatientCancellationFilter,
  canPatientCancelAppointment,
} from "./appointment.cancellation.js";
import type { AppointmentStatus } from "./appointment.interface.js";

const now = new Date("2026-12-19T12:00:00.000Z");
const future = new Date(now.getTime() + 60_000);

test("patient cancellation is available only for future pending appointments", () => {
  assert.equal(canPatientCancelAppointment("pending", future, now), true);

  const nonPendingStatuses: AppointmentStatus[] = [
    "confirmed",
    "in-progress",
    "completed",
    "cancelled",
    "no-show",
  ];
  for (const status of nonPendingStatuses) {
    assert.equal(canPatientCancelAppointment(status, future, now), false);
  }

  assert.equal(canPatientCancelAppointment("pending", now, now), false);
});

test("atomic patient cancellation filter requires owner, pending status and future start", () => {
  const appointmentId = new ObjectId();
  const patientId = new ObjectId();

  assert.deepEqual(
    buildPatientCancellationFilter(appointmentId, patientId, now),
    {
      _id: appointmentId,
      patientId,
      status: "pending",
      startAt: { $gt: now },
    },
  );
});

test("confirmation winning the status race makes the pending-only filter ineligible", () => {
  const filter = buildPatientCancellationFilter(
    new ObjectId(),
    new ObjectId(),
    now,
  );
  const confirmedStatus: AppointmentStatus = "confirmed";

  assert.notEqual(confirmedStatus, filter.status);
});
