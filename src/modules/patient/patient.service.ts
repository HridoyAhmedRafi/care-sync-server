import type { ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { usersCollection } from "../user/user.service.js";

export function buildOwnMedicalHistoryFilter(patientId: ObjectId) {
  return { _id: patientId, role: "user" as const };
}

export async function getMedicalHistory(
  patientId: ObjectId,
): Promise<string | null> {
  const user = await usersCollection().findOne(
    buildOwnMedicalHistoryFilter(patientId),
    { projection: { medicalHistory: 1 } },
  );
  if (!user) throw new ApiError(404, "Patient profile not found.");
  return user.medicalHistory ?? null;
}

export async function updateMedicalHistory(
  patientId: ObjectId,
  medicalHistory: string | null,
): Promise<string | null> {
  const updated = await usersCollection().findOneAndUpdate(
    buildOwnMedicalHistoryFilter(patientId),
    { $set: { medicalHistory, updatedAt: new Date() } },
    { returnDocument: "after", projection: { medicalHistory: 1 } },
  );
  if (!updated) throw new ApiError(404, "Patient profile not found.");
  return updated.medicalHistory ?? null;
}
