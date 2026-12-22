import { toNodeHandler } from "better-auth/node";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { allowedOrigins, env } from "./config/env.js";
import type { Auth } from "./lib/auth.js";
import { errorHandler, notFoundHandler } from "./middlewares/error.middleware.js";
import { analyticsRouter } from "./modules/analytics/analytics.route.js";
import { stripeWebhookHandler } from "./modules/payment/payment.webhook.controller.js";
import { apiRouter } from "./routes/index.js";
import { ApiError } from "./utils/ApiError.js";
import { asyncHandler } from "./utils/asyncHandler.js";
import { sendSuccess } from "./utils/sendResponse.js";

export const API_PREFIX = "/api/v1";

export function createApp(auth: Auth) {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new ApiError(403, "Origin not allowed by CORS"));
      },
      credentials: true,
    }),
  );

  // Better Auth must receive the raw request stream before the JSON body parser.
  app.all("/api/auth/*splat", toNodeHandler(auth));

  // Stripe signature verification requires the raw request body, so mount the
  // webhook before express.json() without disturbing other routes.
  app.post(
    `${API_PREFIX}/payments/webhook`,
    express.raw({ type: "application/json" }),
    asyncHandler(stripeWebhookHandler),
  );

  const defaultJsonParser = express.json({ limit: "1mb" });
  app.use((req, res, next) => {
    if (req.method === "POST" && req.path === `${API_PREFIX}/uploads/image`) {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  app.get("/", (_req, res) => {
    sendSuccess(res, {
      message: "CareSync API",
      data: {
        name: "CareSync API",
        version: "1.0.0",
        environment: env.NODE_ENV,
        apiPrefix: API_PREFIX,
      },
    });
  });

  app.use(API_PREFIX, apiRouter);

  // Assignment-mandated exact operator analytics endpoint (outside /api/v1).
  app.use("/api/analytics", analyticsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
