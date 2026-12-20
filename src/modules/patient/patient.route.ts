import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  getMyMedicalHistory,
  putMyMedicalHistory,
} from "./patient.controller.js";

export const patientRouter = Router();

patientRouter.use(requireAuth, requireRole("user"));
patientRouter.get("/medical-history", asyncHandler(getMyMedicalHistory));
patientRouter.put("/medical-history", asyncHandler(putMyMedicalHistory));
