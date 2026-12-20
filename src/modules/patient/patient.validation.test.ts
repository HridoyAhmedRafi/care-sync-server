import assert from "node:assert/strict";
import test from "node:test";
import { ObjectId } from "mongodb";
import { updateMedicalHistorySchema } from "./patient.validation.js";
import { buildOwnMedicalHistoryFilter } from "./patient.service.js";

test("medical history accepts only optional bounded patient-owned text", () => {
  assert.deepEqual(updateMedicalHistorySchema.parse({ medicalHistory: null }), {
    medicalHistory: null,
  });
  assert.deepEqual(
    updateMedicalHistorySchema.parse({ medicalHistory: "  Allergic to penicillin  " }),
    { medicalHistory: "Allergic to penicillin" },
  );
  assert.equal(
    updateMedicalHistorySchema.safeParse({
      medicalHistory: "x".repeat(2001),
    }).success,
    false,
  );
  assert.equal(
    updateMedicalHistorySchema.safeParse({
      medicalHistory: "Safe",
      role: "admin",
    }).success,
    false,
  );
});

test("patient medical history updates are scoped by patient ID and user role", () => {
  const patientId = new ObjectId();
  assert.deepEqual(buildOwnMedicalHistoryFilter(patientId), {
    _id: patientId,
    role: "user",
  });
});
