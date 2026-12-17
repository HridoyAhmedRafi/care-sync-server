import type { Request, Response } from "express";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { createDepartmentSchema, updateDepartmentSchema } from "./department.validation.js";
import {
  createDepartment,
  deleteDepartment,
  listDepartments,
  updateDepartment,
} from "./department.service.js";

function parseOrThrow<T>(
  result: { success: true; data: T } | { success: false; error: { issues: unknown } },
  message: string,
): T {
  if (!result.success) {
    throw new ApiError(400, message, { details: result.error.issues });
  }
  return result.data;
}

export async function getAdminDepartments(req: Request, res: Response): Promise<void> {
  const status = typeof req.query.status === "string" ? req.query.status : "all";
  if (!["active", "inactive", "all"].includes(status)) {
    throw new ApiError(400, "Invalid status filter.");
  }

  const departments = await listDepartments(true);
  const filtered =
    status === "all"
      ? departments
      : departments.filter((department) =>
          status === "active" ? department.isActive : !department.isActive,
        );

  sendSuccess(res, {
    message: "Departments retrieved successfully",
    data: { departments: filtered },
  });
}

export async function postDepartment(req: Request, res: Response): Promise<void> {
  const input = parseOrThrow(
    createDepartmentSchema.safeParse(req.body),
    "Invalid department data.",
  );
  const department = await createDepartment(input);
  sendSuccess(res, {
    statusCode: 201,
    message: "Department created successfully",
    data: { department },
  });
}

export async function patchDepartment(req: Request, res: Response): Promise<void> {
  const input = parseOrThrow(
    updateDepartmentSchema.safeParse(req.body),
    "Invalid department data.",
  );
  const department = await updateDepartment(String(req.params.id), input);
  sendSuccess(res, {
    message: "Department updated successfully",
    data: { department },
  });
}

export async function removeDepartment(req: Request, res: Response): Promise<void> {
  await deleteDepartment(String(req.params.id));
  sendSuccess(res, {
    message: "Department deleted successfully",
    data: { deleted: true },
  });
}
