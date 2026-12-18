import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  createPrescription,
  getPrescriptionForActor,
  getPrescriptionPrintHtml,
  listOperatorPrescriptions,
  listPatientPrescriptions,
} from "./prescription.service.js";
import {
  createPrescriptionSchema,
  operatorPrescriptionListQuerySchema,
  patientPrescriptionListQuerySchema,
} from "./prescription.validation.js";

function getAuthId(req: Request): ObjectId {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }
  return new ObjectId(req.authUser.id);
}

function getPrescriptionActor(req: Request): { id: string; role: "user" | "operator" } {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }
  if (req.authUser.role !== "user" && req.authUser.role !== "operator") {
    throw new ApiError(403, "Access denied.");
  }
  return { id: req.authUser.id, role: req.authUser.role };
}

export async function postAppointmentPrescription(
  req: Request,
  res: Response,
): Promise<void> {
  const input = parseWithSchema(
    createPrescriptionSchema,
    req.body ?? {},
    "Invalid prescription details.",
  );
  const ownerId = getAuthId(req);
  const prescription = await createPrescription(
    ownerId,
    ownerId,
    String(req.params.id),
    input,
  );
  sendSuccess(res, {
    statusCode: 201,
    message: "Prescription issued successfully",
    data: { prescription },
  });
}

export async function getMyPrescriptions(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    patientPrescriptionListQuerySchema,
    req.query,
    "Invalid prescription list parameters.",
  );
  const result = await listPatientPrescriptions(getAuthId(req), query);
  sendSuccess(res, {
    message: "Prescriptions retrieved successfully",
    data: result,
  });
}

export async function getOperatorPrescriptions(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    operatorPrescriptionListQuerySchema,
    req.query,
    "Invalid prescription list parameters.",
  );
  const result = await listOperatorPrescriptions(getAuthId(req), query);
  sendSuccess(res, {
    message: "Prescriptions retrieved successfully",
    data: result,
  });
}

export async function getPrescriptionById(
  req: Request,
  res: Response,
): Promise<void> {
  const prescription = await getPrescriptionForActor(
    getPrescriptionActor(req),
    String(req.params.id),
  );
  sendSuccess(res, {
    message: "Prescription retrieved successfully",
    data: { prescription },
  });
}

export async function printPrescription(
  req: Request,
  res: Response,
): Promise<void> {
  const result = await getPrescriptionPrintHtml(
    getPrescriptionActor(req),
    String(req.params.id),
  );
  const disposition = req.query.download === "1" ? "attachment" : "inline";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `${disposition}; filename="${result.filename}"`,
  );
  res.setHeader("Cache-Control", "no-store");
  res.status(200).send(result.html);
}
