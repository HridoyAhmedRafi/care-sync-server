import assert from "node:assert/strict";
import test from "node:test";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ApiError } from "../utils/ApiError.js";
import { requireAuth, requireRole } from "./auth.middleware.js";

async function runMiddleware(handler: RequestHandler, req: Partial<Request>) {
  let forwarded: unknown;
  let nextCalled = false;
  const next = ((error?: unknown) => {
    forwarded = error;
    nextCalled = true;
  }) as NextFunction;
  await handler(req as Request, {} as Response, next);
  return { forwarded, nextCalled };
}

test("admin endpoints reject unauthenticated requests", async () => {
  for (const headers of [{}, { authorization: "Basic abc" }]) {
    const { forwarded, nextCalled } = await runMiddleware(requireAuth, { headers });
    assert.equal(nextCalled, true);
    assert.ok(forwarded instanceof ApiError);
    assert.equal(forwarded.statusCode, 401);
  }
});

test("admin authorization requires the admin role", async () => {
  const guard = requireRole("admin");

  const unauthenticated = await runMiddleware(guard, {});
  assert.ok(unauthenticated.forwarded instanceof ApiError);
  assert.equal(unauthenticated.forwarded.statusCode, 401);

  const operator = await runMiddleware(guard, {
    authUser: { role: "operator" } as unknown as Request["authUser"],
  });
  assert.ok(operator.forwarded instanceof ApiError);
  assert.equal(operator.forwarded.statusCode, 403);

  const admin = await runMiddleware(guard, {
    authUser: { role: "admin" } as unknown as Request["authUser"],
  });
  assert.equal(admin.forwarded, undefined);
  assert.equal(admin.nextCalled, true);
});
