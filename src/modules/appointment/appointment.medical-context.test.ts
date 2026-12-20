import assert from "node:assert/strict";
import test from "node:test";
import { ObjectId } from "mongodb";
import { createAppointmentSchema } from "./appointment.validation.js";
import { buildAuthorizedMedicalContextFilter } from "./appointment.service.js";

test("appointment symptoms are optional and safely bounded", () => {
  assert.deepEqual(createAppointmentSchema.parse({ slotId: "507f1f77bcf86cd799439011" }), {
    slotId: "507f1f77bcf86cd799439011",
    symptoms: null,
  });
  assert.deepEqual(
    createAppointmentSchema.parse({
      slotId: "507f1f77bcf86cd799439011",
      symptoms: "  Fever and headache  ",
    }),
    {
      slotId: "507f1f77bcf86cd799439011",
      symptoms: "Fever and headache",
    },
  );
  assert.equal(
    createAppointmentSchema.safeParse({
      slotId: "507f1f77bcf86cd799439011",
      symptoms: "x".repeat(1001),
    }).success,
    false,
  );
});

test("operator medical context queries include both appointment and provider ownership", () => {
  const providerId = new ObjectId();
  const appointmentId = new ObjectId();
  assert.deepEqual(
    buildAuthorizedMedicalContextFilter(providerId, appointmentId),
    { _id: appointmentId, providerId },
  );
});
