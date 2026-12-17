import { Router } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getPublicDepartments } from "./department.controller.js";

export const departmentRouter = Router();

departmentRouter.get("/", asyncHandler(getPublicDepartments));
