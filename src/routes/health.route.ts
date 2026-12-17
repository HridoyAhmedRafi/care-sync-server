import { Router } from "express";
import { getDatabaseStatus } from "../config/database.js";
import { sendSuccess } from "../utils/sendResponse.js";

export const healthRouter = Router();

healthRouter.get("/health", (_req, res) => {
  sendSuccess(res, {
    message: "CareSync API is healthy",
    data: {
      status: "ok",
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: getDatabaseStatus(),
    },
  });
});
