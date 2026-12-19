import type { Request, Response } from "express";
import { isGoogleAuthConfigured } from "../../config/env.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import { findUserById, toUserProfile, updateOwnProfileById } from "../user/user.service.js";
import { ApiError } from "../../utils/ApiError.js";
import { updateOwnProfileSchema } from "../user/user.validation.js";

export async function getMe(req: Request, res: Response): Promise<void> {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }

  const user = await findUserById(req.authUser.id);
  if (!user) {
    throw new ApiError(404, "User profile not found.");
  }

  sendSuccess(res, {
    message: "Authenticated user profile",
    data: { user: toUserProfile(user) },
  });
}

export async function patchMe(req: Request, res: Response): Promise<void> {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }

  const updates = parseWithSchema(
    updateOwnProfileSchema,
    req.body,
    "Invalid profile update.",
  );
  const user = await updateOwnProfileById(req.authUser.id, updates);
  if (!user) {
    throw new ApiError(404, "User profile not found.");
  }

  sendSuccess(res, {
    message: "Profile updated successfully",
    data: { user: toUserProfile(user) },
  });
}

export function getAuthProviders(_req: Request, res: Response): void {
  sendSuccess(res, {
    message: "Available authentication providers",
    data: {
      emailPassword: true,
      google: isGoogleAuthConfigured,
    },
  });
}
