import assert from "node:assert/strict";
import test from "node:test";
import { ObjectId } from "mongodb";
import { createAppointmentSchema } from "./appointment.validation.js";
import { buildAuthorizedMedicalContextFilter } from "./appointment.service.js";

test("appointment symptoms are required and safely bounded", () => {
  const slotId = "507f1f77bcf86cd799439011";

  for (const input of [
    { slotId },
    { slotId, symptoms: "" },
    { slotId, symptoms: "   \t\n  " },
    { slotId, symptoms: null },
  ]) {
    const result = createAppointmentSchema.safeParse(input);
    assert.equal(result.success, false);
    if (!result.success) {
      assert.equal(
        result.error.issues[0]?.message,
        "Symptoms or reason for visit is required.",
      );
    }
  }

  assert.deepEqual(
    createAppointmentSchema.parse({
      slotId,
      symptoms: "  Fever and headache  ",
    }),
    {
      slotId,
      symptoms: "Fever and headache",
    },
  );
  assert.equal(
    createAppointmentSchema.safeParse({
      slotId,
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
