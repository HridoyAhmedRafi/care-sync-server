import { Router } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getDoctorAvailability, getDoctorSlots } from "./slot.controller.js";

export const slotPublicRouter = Router();

slotPublicRouter.get("/doctors/:id/availability", asyncHandler(getDoctorAvailability));
slotPublicRouter.get("/doctors/:id/slots", asyncHandler(getDoctorSlots));
