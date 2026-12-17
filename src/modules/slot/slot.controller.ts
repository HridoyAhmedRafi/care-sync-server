import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  listPublicDoctorAvailability,
  listPublicDoctorSlots,
} from "./slot.service.js";
import {
  publicDoctorAvailabilityQuerySchema,
  publicDoctorSlotsQuerySchema,
} from "./slot.validation.js";

export async function getDoctorAvailability(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    publicDoctorAvailabilityQuerySchema,
    req.query,
    "Invalid availability query parameters.",
  );
  const result = await listPublicDoctorAvailability(String(req.params.id), query);
  sendSuccess(res, {
    message: "Doctor availability retrieved successfully",
    data: result,
  });
}

export async function getDoctorSlots(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    publicDoctorSlotsQuerySchema,
    req.query,
    "Invalid slot query parameters.",
  );
  const result = await listPublicDoctorSlots(String(req.params.id), query.date);
  sendSuccess(res, {
    message: "Doctor slots retrieved successfully",
    data: result,
  });
}
