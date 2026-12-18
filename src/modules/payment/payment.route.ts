import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  downloadMyReceipt,
  getMyCheckoutSessionStatus,
  getMyPaymentInfo,
  getMyTransaction,
  getMyTransactions,
  postCheckoutSession,
} from "./payment.controller.js";

export const paymentRouter = Router();

paymentRouter.use(requireAuth, requireRole("user"));

paymentRouter.post("/checkout", asyncHandler(postCheckoutSession));
paymentRouter.get("/", asyncHandler(getMyTransactions));
paymentRouter.get("/appointments/:appointmentId", asyncHandler(getMyPaymentInfo));
paymentRouter.get(
  "/checkout-sessions/:sessionId",
  asyncHandler(getMyCheckoutSessionStatus),
);
paymentRouter.get("/:id/receipt", asyncHandler(downloadMyReceipt));
paymentRouter.get("/:id", asyncHandler(getMyTransaction));
