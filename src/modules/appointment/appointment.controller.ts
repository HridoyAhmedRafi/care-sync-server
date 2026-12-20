import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  bookAppointment,
  cancelPatientAppointment,
  getPatientAppointment,
  listPatientAppointments,
} from "./appointment.service.js";
import {
  cancelAppointmentSchema,
  createAppointmentSchema,
  patientAppointmentListQuerySchema,
} from "./appointment.validation.js";

function getPatientId(req: Request): ObjectId {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }
  return new ObjectId(req.authUser.id);
}

export async function getMyAppointments(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    patientAppointmentListQuerySchema,
    req.query,
    "Invalid appointment filter parameters.",
  );
  const result = await listPatientAppointments(getPatientId(req), query);
  sendSuccess(res, {
    message: "Appointments retrieved successfully",
    data: result,
  });
}

export async function getMyAppointment(
  req: Request,
  res: Response,
): Promise<void> {
  const appointment = await getPatientAppointment(
    getPatientId(req),
    String(req.params.id),
  );
  sendSuccess(res, {
    message: "Appointment retrieved successfully",
    data: { appointment },
  });
}

export async function createAppointment(
  req: Request,
  res: Response,
): Promise<void> {
  const input = parseWithSchema(
    createAppointmentSchema,
    req.body,
    "Invalid booking request.",
  );
  const appointment = await bookAppointment(
    getPatientId(req),
    input.slotId,
    input.symptoms,
  );
  sendSuccess(res, {
    statusCode: 201,
    message: "Appointment booked successfully",
    data: { appointment },
  });
}

export async function cancelMyAppointment(
  req: Request,
  res: Response,
): Promise<void> {
  const input = parseWithSchema(
    cancelAppointmentSchema,
    req.body ?? {},
    "Invalid cancellation request.",
  );
  const appointment = await cancelPatientAppointment(
    getPatientId(req),
    String(req.params.id),
    input,
  );
  sendSuccess(res, {
    message: "Appointment cancelled successfully",
    data: { appointment },
  });
}
