import { Router } from "express";
import {
  requireApprovedOperator,
  requireAuth,
  requireRole,
} from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getOperatorAnalyticsReportHandler } from "./analytics.controller.js";

export const analyticsRouter = Router();

analyticsRouter.get(
  "/operator",
  requireAuth,
  requireRole("operator"),
  requireApprovedOperator,
  asyncHandler(getOperatorAnalyticsReportHandler),
);
