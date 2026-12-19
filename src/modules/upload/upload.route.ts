import express, { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getUploadStatus, uploadImage } from "./upload.controller.js";
import { MAX_IMAGE_UPLOAD_BODY_BYTES } from "./upload.validation.js";

export const uploadRouter = Router();

uploadRouter.use(requireAuth);

uploadRouter.get("/status", getUploadStatus);
uploadRouter.post(
  "/image",
  express.json({ limit: MAX_IMAGE_UPLOAD_BODY_BYTES }),
  asyncHandler(uploadImage),
);
