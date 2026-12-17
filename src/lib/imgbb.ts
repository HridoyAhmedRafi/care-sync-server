import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

export interface ImgBBUploadResult {
  url: string;
  displayUrl: string;
  thumbUrl: string;
  deleteUrl: string | null;
}

interface ImgBBResponse {
  success?: boolean;
  data?: {
    url?: string;
    display_url?: string;
    thumb?: { url?: string };
    delete_url?: string;
  };
  error?: { message?: string };
}

export function isImgBBConfigured(): boolean {
  return Boolean(env.IMGBB_API_KEY);
}

/**
 * Uploads a base64-encoded image to ImgBB using the server-side API key.
 * Only public profile/avatar images should be sent here — never private
 * medical license or identity documents.
 */
export async function uploadImageToImgBB(
  base64Image: string,
  name?: string,
): Promise<ImgBBUploadResult> {
  const apiKey = env.IMGBB_API_KEY;
  if (!apiKey) {
    throw new ApiError(
      503,
      "Image uploads are currently unavailable because the server is not configured for image hosting.",
    );
  }

  const form = new FormData();
  form.append("image", base64Image);
  if (name) form.append("name", name);

  let response: Response;
  try {
    response = await fetch(
      `https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(20_000),
      },
    );
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ApiError(504, "The image upload service timed out. Please try again.");
    }
    throw new ApiError(502, "Unable to reach the image upload service.");
  }

  const body = (await response.json().catch(() => null)) as ImgBBResponse | null;

  if (!response.ok || !body?.success || !body.data?.url) {
    throw new ApiError(502, "The image upload service rejected the request.", {
      details: body?.error?.message ? { providerMessage: body.error.message } : undefined,
    });
  }

  const url = body.data.url;
  return {
    url,
    displayUrl: body.data.display_url ?? url,
    thumbUrl: body.data.thumb?.url ?? url,
    deleteUrl: body.data.delete_url ?? null,
  };
}
