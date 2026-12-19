import { z } from "zod";

const DATA_URL_PATTERN = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i;
const RAW_BASE64_PATTERN = /^[A-Za-z0-9+/=\s]+$/;

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_UPLOAD_BODY_BYTES = 8 * 1024 * 1024;

export const uploadImageSchema = z
  .object({
    image: z.string().trim().min(1, "An image is required"),
    name: z
      .string()
      .trim()
      .max(60, "Image name must be at most 60 characters")
      .regex(/^[A-Za-z0-9 _-]*$/, "Image name contains unsupported characters")
      .optional(),
  })
  .strict();

export interface ParsedImageUpload {
  base64: string;
  mimeType: string;
  sizeBytes: number;
}

export function parseImagePayload(image: string): ParsedImageUpload {
  const trimmed = image.trim();
  const dataUrlMatch = DATA_URL_PATTERN.exec(trimmed);

  let base64: string;
  let mimeType: string;

  if (dataUrlMatch) {
    mimeType = `image/${(dataUrlMatch[1] ?? "png").toLowerCase().replace("jpg", "jpeg")}`;
    base64 = (dataUrlMatch[2] ?? "").replace(/\s+/g, "");
  } else {
    if (!RAW_BASE64_PATTERN.test(trimmed)) {
      throw new Error("Unsupported image encoding.");
    }
    base64 = trimmed.replace(/\s+/g, "");
    mimeType = "image/png";
  }

  if (base64.length === 0) {
    throw new Error("The image is empty.");
  }

  const sizeBytes = Buffer.from(base64, "base64").byteLength;
  if (sizeBytes === 0) {
    throw new Error("The image could not be decoded.");
  }
  if (sizeBytes > MAX_IMAGE_BYTES) {
    throw new Error("The image must be 5 MB or smaller.");
  }

  return { base64, mimeType, sizeBytes };
}
