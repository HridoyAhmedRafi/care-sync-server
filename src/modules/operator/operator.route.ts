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
