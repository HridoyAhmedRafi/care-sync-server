import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getAuthProviders, getMe, patchMe } from "./auth.controller.js";

export const authRouter = Router();

authRouter.get("/providers", getAuthProviders);
authRouter.get("/me", requireAuth, asyncHandler(getMe));
authRouter.patch("/me", requireAuth, asyncHandler(patchMe));
