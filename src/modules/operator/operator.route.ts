import { Router } from "express";
import {
  requireApprovedOperator,
  requireAuth,
  requireRole,
} from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  getOperatorApplication,
  getOperatorDashboard,
} from "./operator.controller.js";
import {
  createOperatorProviderProfile,
  getOperatorProviderProfile,
  submitOperatorProviderProfile,
  updateOperatorProviderProfile,
} from "../provider/provider.operator.controller.js";
import {
  blockOperatorSlot,
  getOperatorSlots,
  patchOperatorSlot,
  postOperatorSlot,
  postOperatorSlotsBulk,
  removeOperatorSlot,
  unblockOperatorSlot,
} from "../slot/slot.operator.controller.js";
import {
  getOperatorAppointmentById,
  getOperatorAppointmentMedicalContextById,
  getOperatorAppointments,
  patchOperatorAppointmentStatus,
} from "../appointment/appointment.operator.controller.js";
import { getOperatorPrescriptions } from "../prescription/prescription.controller.js";
import { getOperatorAnalyticsOverviewHandler } from "../analytics/analytics.controller.js";

export const operatorRouter = Router();

operatorRouter.use(requireAuth, requireRole("operator"));

operatorRouter.get("/application", asyncHandler(getOperatorApplication));
operatorRouter.get(
  "/dashboard",
  requireApprovedOperator,
  asyncHandler(getOperatorDashboard),
);

// Provider profile management is available to every operator account so pending
// and rejected applicants can submit their professional details for verification.
operatorRouter.get("/profile", asyncHandler(getOperatorProviderProfile));
operatorRouter.post("/profile", asyncHandler(createOperatorProviderProfile));
operatorRouter.patch("/profile", asyncHandler(updateOperatorProviderProfile));
operatorRouter.post("/profile/submit", asyncHandler(submitOperatorProviderProfile));

// Slot management and appointment queue require an approved operator account.
operatorRouter.get("/slots", requireApprovedOperator, asyncHandler(getOperatorSlots));
operatorRouter.post("/slots", requireApprovedOperator, asyncHandler(postOperatorSlot));
operatorRouter.post(
  "/slots/bulk",
  requireApprovedOperator,
  asyncHandler(postOperatorSlotsBulk),
);
operatorRouter.patch("/slots/:id", requireApprovedOperator, asyncHandler(patchOperatorSlot));
operatorRouter.delete("/slots/:id", requireApprovedOperator, asyncHandler(removeOperatorSlot));
operatorRouter.patch(
  "/slots/:id/block",
  requireApprovedOperator,
  asyncHandler(blockOperatorSlot),
);
operatorRouter.patch(
  "/slots/:id/unblock",
  requireApprovedOperator,
  asyncHandler(unblockOperatorSlot),
);

operatorRouter.get(
  "/appointments",
  requireApprovedOperator,
  asyncHandler(getOperatorAppointments),
);
operatorRouter.get(
  "/appointments/:id",
  requireApprovedOperator,
  asyncHandler(getOperatorAppointmentById),
);
operatorRouter.get(
  "/appointments/:id/medical-context",
  requireApprovedOperator,
  asyncHandler(getOperatorAppointmentMedicalContextById),
);
operatorRouter.patch(
  "/appointments/:id/status",
  requireApprovedOperator,
  asyncHandler(patchOperatorAppointmentStatus),
);
operatorRouter.get(
  "/prescriptions",
  requireApprovedOperator,
  asyncHandler(getOperatorPrescriptions),
);
operatorRouter.get(
  "/analytics/overview",
  requireApprovedOperator,
  asyncHandler(getOperatorAnalyticsOverviewHandler),
);
