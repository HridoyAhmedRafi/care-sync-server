import type { ErrorRequestHandler, RequestHandler } from "express";
import { ApiError } from "../utils/ApiError.js";
import { env } from "../config/env.js";

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  let statusCode = 500;
  let message = "Internal server error";
  let details: unknown;

  if (error instanceof ApiError) {
    statusCode = error.statusCode;
    message = error.message;
    details = error.details;
  } else if (error instanceof SyntaxError && "status" in error && error.status === 400) {
    statusCode = 400;
    message = "Invalid JSON payload";
  } else if (error instanceof Error) {
    if (env.NODE_ENV !== "production") {
      message = error.message;
    }
  }

  if (statusCode >= 500 && env.NODE_ENV !== "test") {
    console.error(error);
  }

  const body: Record<string, unknown> = {
    success: false,
    message,
  };

  if (details !== undefined) body.details = details;
  if (env.NODE_ENV === "development" && error instanceof Error) {
    body.stack = error.stack;
  }

  res.status(statusCode).json(body);
};
