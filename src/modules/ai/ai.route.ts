import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { postHealthAssistant } from "./ai.controller.js";

export const aiRouter = Router();

aiRouter.use(requireAuth, requireRole("user"));
aiRouter.post("/health-assistant", asyncHandler(postHealthAssistant));
