import assert from "node:assert/strict";
import test from "node:test";
import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/ApiError.js";
import { errorHandler, notFoundHandler } from "./error.middleware.js";

function createResponse() {
  const response = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
  return response;
}

test("unknown API routes return a safe consistent 404", () => {
  const req = { method: "GET", originalUrl: "/api/v1/private/internal-path" } as Request;
  let forwarded: unknown;
  notFoundHandler(req, {} as Response, ((error: unknown) => {
    forwarded = error;
  }) as NextFunction);

  assert.ok(forwarded instanceof ApiError);
  assert.equal(forwarded.statusCode, 404);
  assert.equal(forwarded.message, "API endpoint not found.");
  assert.equal(forwarded.message.includes("private"), false);
});

test("validation and API errors use the shared envelope without stack traces", () => {
  for (const error of [
    new ApiError(400, "Invalid request.", { details: { field: "message" } }),
    new SyntaxError("Unexpected token"),
  ]) {
    const res = createResponse();
    if (error instanceof SyntaxError) {
      Object.assign(error, { status: 400 });
    }
    errorHandler(error, {} as Request, res as unknown as Response, (() => {}) as NextFunction);
    assert.equal(res.statusCode, 400);
    assert.equal(typeof res.body, "object");
    assert.equal(JSON.stringify(res.body).includes("stack"), false);
  }
});

test("payload-too-large and unexpected errors use safe status responses", () => {
  const tooLarge = createResponse();
  const payloadError = Object.assign(new Error("request entity too large"), { status: 413 });
  errorHandler(payloadError, {} as Request, tooLarge as unknown as Response, (() => {}) as NextFunction);
  assert.equal(tooLarge.statusCode, 413);
  assert.equal(tooLarge.body && (tooLarge.body as { message: string }).message, "Request payload is too large.");

  const unexpected = createResponse();
  errorHandler(
    new Error("database password and internal host"),
    {} as Request,
    unexpected as unknown as Response,
    (() => {}) as NextFunction,
  );
  assert.equal(unexpected.statusCode >= 500, true);
  assert.equal(JSON.stringify(unexpected.body).includes("database password"), false);
  assert.equal(JSON.stringify(unexpected.body).includes("stack"), false);
});
