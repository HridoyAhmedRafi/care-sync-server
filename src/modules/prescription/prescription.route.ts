import { Router } from "express";
import {
  requireApprovedOperator,
  requireAuth,
  requireRole,
} from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  getMyPrescriptions,
  getPrescriptionById,
  postAppointmentPrescription,
  printPrescription,
} from "./prescription.controller.js";

/**
 * Operator prescription issuance is mounted at /appointments before the
 * patient-scoped appointment router so the same REST path can be used.
 */
export const appointmentPrescriptionRouter = Router();

appointmentPrescriptionRouter.post(
  "/:id/prescriptions",
  requireAuth,
  requireRole("operator"),
  requireApprovedOperator,
  asyncHandler(postAppointmentPrescription),
);

export const prescriptionRouter = Router();

prescriptionRouter.use(requireAuth, requireRole("user", "operator"));

prescriptionRouter.get(
  "/my",
  requireRole("user"),
  asyncHandler(getMyPrescriptions),
);
prescriptionRouter.get("/:id/print", asyncHandler(printPrescription));
prescriptionRouter.get("/:id", asyncHandler(getPrescriptionById));
