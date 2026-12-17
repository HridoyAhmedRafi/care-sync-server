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

export const operatorRouter = Router();

operatorRouter.use(requireAuth, requireRole("operator"));

operatorRouter.get("/application", asyncHandler(getOperatorApplication));
operatorRouter.get(
  "/dashboard",
  requireApprovedOperator,
  asyncHandler(getOperatorDashboard),
);
