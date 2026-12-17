import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  getAdminAppointment,
  listAdminAppointments,
} from "./appointment.service.js";
import { adminAppointmentListQuerySchema } from "./appointment.validation.js";

export async function getAdminAppointments(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    adminAppointmentListQuerySchema,
    req.query,
    "Invalid appointment filter parameters.",
  );
  const result = await listAdminAppointments(query);
  sendSuccess(res, {
    message: "Appointments retrieved successfully",
    data: result,
  });
}

export async function getAdminAppointmentById(
  req: Request,
  res: Response,
): Promise<void> {
  const appointment = await getAdminAppointment(String(req.params.id));
  sendSuccess(res, {
    message: "Appointment retrieved successfully",
    data: { appointment },
  });
}
