import type { Request, Response } from "express";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { listOperatorsQuerySchema } from "./admin.validation.js";
import { listOperators, setOperatorApprovalStatus } from "./admin.service.js";

export async function getOperators(req: Request, res: Response): Promise<void> {
  const parsed = listOperatorsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, "Invalid query parameters.", {
      details: parsed.error.issues,
    });
  }

  const operators = await listOperators(parsed.data.status);
  sendSuccess(res, {
    message: "Operators retrieved successfully",
    data: { operators },
  });
}

export async function approveOperator(req: Request, res: Response): Promise<void> {
  const operator = await setOperatorApprovalStatus(
    String(req.params.id),
    "approved",
    req.authUser?.id,
  );
  sendSuccess(res, {
    message: "Doctor/clinic application approved",
    data: { operator },
  });
}

export async function rejectOperator(req: Request, res: Response): Promise<void> {
  const operator = await setOperatorApprovalStatus(
    String(req.params.id),
    "rejected",
    req.authUser?.id,
  );
  sendSuccess(res, {
    message: "Doctor/clinic application rejected",
    data: { operator },
  });
}
