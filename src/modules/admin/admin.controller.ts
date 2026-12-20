import type { Request, Response } from "express";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  listOperatorsQuerySchema,
  listUsersQuerySchema,
  updateUserRoleSchema,
} from "./admin.validation.js";
import {
  listOperators,
  listUsers,
  setOperatorApprovalStatus,
  setUserRole,
} from "./admin.service.js";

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

export async function getUsers(req: Request, res: Response): Promise<void> {
  const query = parseWithSchema(
    listUsersQuerySchema,
    req.query,
    "Invalid query parameters.",
  );
  const users = await listUsers(query.role);
  sendSuccess(res, {
    message: "Users retrieved successfully",
    data: { users },
  });
}

export async function patchUserRole(req: Request, res: Response): Promise<void> {
  const input = parseWithSchema(
    updateUserRoleSchema,
    req.body,
    "Invalid role update.",
  );
  const user = await setUserRole(
    String(req.params.id),
    input.role,
    req.authUser?.id,
  );
  sendSuccess(res, {
    message: "User role updated successfully",
    data: { user },
  });
}
