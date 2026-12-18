import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  getAdminTransaction,
  listAdminTransactions,
} from "./payment.service.js";
import { adminTransactionListQuerySchema } from "./payment.validation.js";

export async function getAdminTransactions(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    adminTransactionListQuerySchema,
    req.query,
    "Invalid transaction filter parameters.",
  );
  const result = await listAdminTransactions(query);
  sendSuccess(res, {
    message: "Transactions retrieved successfully",
    data: result,
  });
}

export async function getAdminTransactionById(
  req: Request,
  res: Response,
): Promise<void> {
  const transaction = await getAdminTransaction(String(req.params.id));
  sendSuccess(res, {
    message: "Transaction retrieved successfully",
    data: { transaction },
  });
}
