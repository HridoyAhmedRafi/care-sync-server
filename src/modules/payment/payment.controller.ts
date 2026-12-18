import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  createCheckoutSession,
  getCheckoutSessionStatus,
  getPatientPaymentInfo,
  getPatientReceiptHtml,
  getPatientTransaction,
  listPatientTransactions,
} from "./payment.service.js";
import {
  checkoutSessionIdSchema,
  createCheckoutSessionSchema,
  patientTransactionListQuerySchema,
} from "./payment.validation.js";

function getPatientId(req: Request): ObjectId {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }
  return new ObjectId(req.authUser.id);
}

export async function postCheckoutSession(
  req: Request,
  res: Response,
): Promise<void> {
  const input = parseWithSchema(
    createCheckoutSessionSchema,
    req.body ?? {},
    "Invalid payment request.",
  );
  const result = await createCheckoutSession(getPatientId(req), input.appointmentId);
  sendSuccess(res, {
    statusCode: result.reused ? 200 : 201,
    message: result.reused
      ? "Existing checkout session is still active"
      : "Checkout session created",
    data: result,
  });
}

export async function getMyPaymentInfo(
  req: Request,
  res: Response,
): Promise<void> {
  const payment = await getPatientPaymentInfo(
    getPatientId(req),
    String(req.params.appointmentId),
  );
  sendSuccess(res, {
    message: "Payment information retrieved successfully",
    data: { payment },
  });
}

export async function getMyTransactions(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    patientTransactionListQuerySchema,
    req.query,
    "Invalid payment history parameters.",
  );
  const result = await listPatientTransactions(getPatientId(req), query);
  sendSuccess(res, {
    message: "Payment history retrieved successfully",
    data: result,
  });
}

export async function getMyTransaction(
  req: Request,
  res: Response,
): Promise<void> {
  const transaction = await getPatientTransaction(
    getPatientId(req),
    String(req.params.id),
  );
  sendSuccess(res, {
    message: "Transaction retrieved successfully",
    data: { transaction },
  });
}

export async function getMyCheckoutSessionStatus(
  req: Request,
  res: Response,
): Promise<void> {
  const sessionId = parseWithSchema(
    checkoutSessionIdSchema,
    String(req.params.sessionId ?? ""),
    "Invalid checkout session identifier.",
  );
  const result = await getCheckoutSessionStatus(getPatientId(req), sessionId);
  sendSuccess(res, {
    message: "Checkout session status retrieved successfully",
    data: result,
  });
}

export async function downloadMyReceipt(
  req: Request,
  res: Response,
): Promise<void> {
  const receipt = await getPatientReceiptHtml(
    getPatientId(req),
    String(req.params.id),
  );
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${receipt.filename}"`,
  );
  res.setHeader("Cache-Control", "no-store");
  res.status(200).send(receipt.html);
}
