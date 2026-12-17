import type { Request, Response } from "express";
import { isImgBBConfigured, uploadImageToImgBB } from "../../lib/imgbb.js";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import { parseImagePayload, uploadImageSchema } from "./upload.validation.js";

export function getUploadStatus(_req: Request, res: Response): void {
  sendSuccess(res, {
    message: "Image upload status",
    data: { configured: isImgBBConfigured() },
  });
}

export async function uploadImage(req: Request, res: Response): Promise<void> {
  const input = parseWithSchema(uploadImageSchema, req.body, "Invalid image upload payload.");

  let parsed: ReturnType<typeof parseImagePayload>;
  try {
    parsed = parseImagePayload(input.image);
  } catch (error) {
    throw new ApiError(
      400,
      error instanceof Error ? error.message : "Invalid image payload.",
    );
  }

  const result = await uploadImageToImgBB(parsed.base64, input.name);
  sendSuccess(res, {
    statusCode: 201,
    message: "Image uploaded successfully",
    data: result,
  });
}
