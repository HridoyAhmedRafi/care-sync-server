import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { approveOperator, getOperators, rejectOperator } from "./admin.controller.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole("admin"));

adminRouter.get("/operators", asyncHandler(getOperators));
adminRouter.patch("/operators/:id/approve", asyncHandler(approveOperator));
adminRouter.patch("/operators/:id/reject", asyncHandler(rejectOperator));
