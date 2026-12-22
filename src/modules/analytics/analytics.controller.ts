import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  getAdminAnalyticsDoctors,
  getAdminAnalyticsOverview,
  getAdminAnalyticsRevenue,
  getOperatorAnalyticsOverview,
  getOperatorAnalyticsReport,
} from "./analytics.service.js";
import {
  adminAnalyticsDoctorsQuerySchema,
  analyticsRangeQuerySchema,
} from "./analytics.validation.js";

function getAuthId(req: Request): ObjectId {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }
  return new ObjectId(req.authUser.id);
}

export async function getOperatorAnalyticsOverviewHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    analyticsRangeQuerySchema,
    req.query,
    "Invalid analytics date range.",
  );
  const overview = await getOperatorAnalyticsOverview(getAuthId(req), query);
  res.setHeader("Cache-Control", "no-store");
  sendSuccess(res, {
    message: "Operator analytics retrieved successfully",
    data: overview,
  });
}

export async function getOperatorAnalyticsReportHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    analyticsRangeQuerySchema,
    req.query,
    "Invalid analytics date range.",
  );
  const report = await getOperatorAnalyticsReport(getAuthId(req), query);
  res.setHeader("Cache-Control", "no-store");
  sendSuccess(res, {
    message: "Operator analytics retrieved successfully",
    data: report,
  });
}

export async function getAdminAnalyticsOverviewHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    analyticsRangeQuerySchema,
    req.query,
    "Invalid analytics date range.",
  );
  const overview = await getAdminAnalyticsOverview(query);
  res.setHeader("Cache-Control", "no-store");
  sendSuccess(res, {
    message: "Admin analytics retrieved successfully",
    data: overview,
  });
}

export async function getAdminAnalyticsDoctorsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    adminAnalyticsDoctorsQuerySchema,
    req.query,
    "Invalid analytics filter parameters.",
  );
  const result = await getAdminAnalyticsDoctors(query);
  res.setHeader("Cache-Control", "no-store");
  sendSuccess(res, {
    message: "Provider performance analytics retrieved successfully",
    data: result,
  });
}

export async function getAdminAnalyticsRevenueHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    analyticsRangeQuerySchema,
    req.query,
    "Invalid analytics date range.",
  );
  const result = await getAdminAnalyticsRevenue(query);
  res.setHeader("Cache-Control", "no-store");
  sendSuccess(res, {
    message: "Revenue analytics retrieved successfully",
    data: result,
  });
}
