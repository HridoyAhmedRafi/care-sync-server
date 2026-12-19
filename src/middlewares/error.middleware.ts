import type { ErrorRequestHandler, RequestHandler } from "express";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new ApiError(404, "API endpoint not found."));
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
  } else if (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    error.status === 413
  ) {
    statusCode = 413;
    message = "Request payload is too large.";
  }

  if (statusCode >= 500 && env.NODE_ENV !== "test") {
    console.error(error);
  }

  const body: Record<string, unknown> = {
    success: false,
    message,
  };

  if (details !== undefined) body.details = details;

  res.status(statusCode).json(body);
};
