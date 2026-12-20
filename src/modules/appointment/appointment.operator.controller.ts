import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  getOperatorAppointmentMedicalContext,
  getOperatorAppointment,
  listOperatorAppointments,
  updateOperatorAppointmentStatus,
} from "./appointment.service.js";
import {
  operatorAppointmentListQuerySchema,
  operatorAppointmentStatusSchema,
} from "./appointment.validation.js";

function getOwnerId(req: Request): ObjectId {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }
  return new ObjectId(req.authUser.id);
}

export async function getOperatorAppointments(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    operatorAppointmentListQuerySchema,
    req.query,
    "Invalid appointment filter parameters.",
  );
  const result = await listOperatorAppointments(getOwnerId(req), query);
  sendSuccess(res, {
    message: "Appointments retrieved successfully",
    data: result,
  });
}

export async function getOperatorAppointmentById(
  req: Request,
  res: Response,
): Promise<void> {
  const appointment = await getOperatorAppointment(
    getOwnerId(req),
    String(req.params.id),
  );
  sendSuccess(res, {
    message: "Appointment retrieved successfully",
    data: { appointment },
  });
}

export async function getOperatorAppointmentMedicalContextById(
  req: Request,
  res: Response,
): Promise<void> {
  const context = await getOperatorAppointmentMedicalContext(
    getOwnerId(req),
    String(req.params.id),
  );
  sendSuccess(res, {
    message: "Patient medical context retrieved successfully",
    data: { context },
  });
}

export async function patchOperatorAppointmentStatus(
  req: Request,
  res: Response,
): Promise<void> {
  const input = parseWithSchema(
    operatorAppointmentStatusSchema,
    req.body,
    "Invalid appointment status update.",
  );
  const ownerId = getOwnerId(req);
  const appointment = await updateOperatorAppointmentStatus(
    ownerId,
    ownerId,
    String(req.params.id),
    input,
  );
  sendSuccess(res, {
    message: "Appointment status updated successfully",
    data: { appointment },
  });
}
