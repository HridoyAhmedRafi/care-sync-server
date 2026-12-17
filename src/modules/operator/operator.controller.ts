import type { Request, Response } from "express";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { findUserById, toUserProfile } from "../user/user.service.js";

export async function getOperatorApplication(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }

  const user = await findUserById(req.authUser.id);
  if (!user) {
    throw new ApiError(404, "User not found.");
  }

  sendSuccess(res, {
    message: "Operator application status",
    data: { user: toUserProfile(user) },
  });
}

export async function getOperatorDashboard(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }

  sendSuccess(res, {
    message: "Operator dashboard access granted",
    data: {
      user: req.authUser,
      access: {
        role: "operator",
        approvalStatus: "approved",
      },
    },
  });
}
