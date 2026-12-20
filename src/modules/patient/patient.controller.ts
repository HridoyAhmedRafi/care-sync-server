import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import { getMedicalHistory, updateMedicalHistory } from "./patient.service.js";
import { updateMedicalHistorySchema } from "./patient.validation.js";

function getPatientId(req: Request): ObjectId {
  if (!req.authUser) throw new ApiError(401, "Authentication required.");
  return new ObjectId(req.authUser.id);
}

export async function getMyMedicalHistory(req: Request, res: Response): Promise<void> {
  const medicalHistory = await getMedicalHistory(getPatientId(req));
  sendSuccess(res, {
    message: "Medical history retrieved successfully",
    data: { medicalHistory },
  });
}

export async function putMyMedicalHistory(req: Request, res: Response): Promise<void> {
  const input = parseWithSchema(
    updateMedicalHistorySchema,
    req.body,
    "Invalid medical history update.",
  );
  const medicalHistory = await updateMedicalHistory(
    getPatientId(req),
    input.medicalHistory,
  );
  sendSuccess(res, {
    message: "Medical history updated successfully",
    data: { medicalHistory },
  });
}
