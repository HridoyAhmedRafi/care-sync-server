import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getUploadStatus, uploadImage } from "./upload.controller.js";

export const uploadRouter = Router();

uploadRouter.use(requireAuth);

uploadRouter.get("/status", getUploadStatus);
uploadRouter.post("/image", asyncHandler(uploadImage));
