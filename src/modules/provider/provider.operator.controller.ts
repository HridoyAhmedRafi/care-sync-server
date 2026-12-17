import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  createOwnProviderProfile,
  getOwnProviderProfile,
  submitOwnProviderProfile,
  updateOwnProviderProfile,
} from "./provider.service.js";
import { createProviderSchema, updateProviderSchema } from "./provider.validation.js";

function getOwnerId(req: Request): ObjectId {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }
  return new ObjectId(req.authUser.id);
}

export async function getOperatorProviderProfile(
  req: Request,
  res: Response,
): Promise<void> {
  const profile = await getOwnProviderProfile(getOwnerId(req));
  sendSuccess(res, {
    message: "Provider profile retrieved successfully",
    data: { profile },
  });
}

export async function createOperatorProviderProfile(
  req: Request,
  res: Response,
): Promise<void> {
  const input = parseWithSchema(
    createProviderSchema,
    req.body,
    "Invalid provider profile data.",
  );
  const profile = await createOwnProviderProfile(getOwnerId(req), input);
  sendSuccess(res, {
    statusCode: 201,
    message: "Provider profile created and submitted for verification",
    data: { profile },
  });
}

export async function updateOperatorProviderProfile(
  req: Request,
  res: Response,
): Promise<void> {
  const input = parseWithSchema(
    updateProviderSchema,
    req.body,
    "Invalid provider profile data.",
  );
  const profile = await updateOwnProviderProfile(getOwnerId(req), input);
  sendSuccess(res, {
    message: "Provider profile updated successfully",
    data: { profile },
  });
}

export async function submitOperatorProviderProfile(
  req: Request,
  res: Response,
): Promise<void> {
  const profile = await submitOwnProviderProfile(getOwnerId(req));
  sendSuccess(res, {
    message: "Provider profile submitted for verification",
    data: { profile },
  });
}
