import type { NextFunction, Request, RequestHandler, Response } from "express";
import { verifyAccessToken } from "../lib/jwt.js";
import {
  findUserById,
  hasActiveSession,
  toAuthenticatedUser,
} from "../modules/user/user.service.js";
import type { Role } from "../modules/user/user.interface.js";
import { ApiError } from "../utils/ApiError.js";

function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export const requireAuth: RequestHandler = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      throw new ApiError(
        401,
        "Authentication required. Provide a Bearer token.",
      );
    }

    let payload;
    try {
      payload = await verifyAccessToken(token);
    } catch {
      throw new ApiError(401, "Invalid or expired access token.");
    }

    if (!payload.sid || !(await hasActiveSession(payload.sid, payload.sub))) {
      throw new ApiError(401, "Session expired or signed out.");
    }

    const user = await findUserById(payload.sub);
    if (!user) {
      throw new ApiError(401, "Account no longer exists.");
    }

    req.authUser = toAuthenticatedUser(user);
    next();
  } catch (error) {
    next(error);
  }
};

export function requireRole(...roles: Role[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    
    if (!req.authUser) {
      next(new ApiError(401, "Authentication required."));
      return;
    }

    if (!roles.includes(req.authUser.role)) {
      next(
        new ApiError(
          403,
          `Access denied. This resource requires one of the following roles: ${roles.join(", ")}.`,
        ),
      );
      return;
    }

    next();
  };
}

export const requireApprovedOperator: RequestHandler = (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  if (!req.authUser) {
    next(new ApiError(401, "Authentication required."));
    return;
  }

  if (req.authUser.role !== "operator") {
    next(new ApiError(403, "Access denied. Operator role required."));
    return;
  }

  if (req.authUser.approvalStatus !== "approved") {
    next(
      new ApiError(
        403,
        req.authUser.approvalStatus === "rejected"
          ? "Your operator application was rejected. Contact an administrator."
          : "Your operator account is pending admin approval.",
      ),
    );
    return;
  }

  next();
};
