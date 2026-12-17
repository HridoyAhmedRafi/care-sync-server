import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/sendResponse.js";
import { listActiveDepartmentsWithCounts } from "./department.service.js";

export async function getPublicDepartments(_req: Request, res: Response): Promise<void> {
  const departments = await listActiveDepartmentsWithCounts();
  sendSuccess(res, {
    message: "Active departments retrieved successfully",
    data: { departments },
  });
}
