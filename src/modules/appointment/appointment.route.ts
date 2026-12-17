import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  cancelMyAppointment,
  createAppointment,
  getMyAppointment,
  getMyAppointments,
} from "./appointment.controller.js";

export const appointmentRouter = Router();

appointmentRouter.use(requireAuth, requireRole("user"));

appointmentRouter.get("/", asyncHandler(getMyAppointments));
appointmentRouter.post("/", asyncHandler(createAppointment));
appointmentRouter.get("/:id", asyncHandler(getMyAppointment));
appointmentRouter.patch("/:id/cancel", asyncHandler(cancelMyAppointment));
