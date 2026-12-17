import type { Response } from "express";

interface SuccessResponseBody<T> {
  success: true;
  message: string;
  data: T;
}

export function sendSuccess<T>(
  res: Response,
  options: { statusCode?: number; message?: string; data: T },
): Response<SuccessResponseBody<T>> {
  return res.status(options.statusCode ?? 200).json({
    success: true,
    message: options.message ?? "Success",
    data: options.data,
  });
}

export function sendNoContent(res: Response): Response {
  return res.status(204).send();
}
