import type { Request, Response } from "express";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  getAdminProvider as getAdminProviderById,
  listAdminProviders as listAdminProvidersService,
  reviewProvider,
} from "./provider.service.js";
import {
  adminProviderListQuerySchema,
  providerReviewNoteSchema,
  rejectProviderSchema,
} from "./provider.validation.js";

function getAdminId(req: Request): string {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }
  return req.authUser.id;
}

export async function getAdminProviders(req: Request, res: Response): Promise<void> {
  const query = parseWithSchema(
    adminProviderListQuerySchema,
    req.query,
    "Invalid provider filter parameters.",
  );
  const { providers, pagination } = await listAdminProvidersService(query);
  sendSuccess(res, {
    message: "Provider profiles retrieved successfully",
    data: { providers, pagination },
  });
}

export async function getAdminProvider(req: Request, res: Response): Promise<void> {
  const provider = await getAdminProviderById(String(req.params.id));
  sendSuccess(res, {
    message: "Provider profile retrieved successfully",
    data: { provider },
  });
}

export async function approveAdminProvider(req: Request, res: Response): Promise<void> {
  const { note } = parseWithSchema(
    providerReviewNoteSchema,
    req.body ?? {},
    "Invalid review payload.",
  );
  const provider = await reviewProvider(String(req.params.id), "approve", getAdminId(req), {
    note,
  });
  sendSuccess(res, {
    message: "Provider profile approved",
    data: { provider },
  });
}

export async function rejectAdminProvider(req: Request, res: Response): Promise<void> {
  const { reason } = parseWithSchema(
    rejectProviderSchema,
    req.body,
    "A rejection reason is required.",
  );
  const provider = await reviewProvider(String(req.params.id), "reject", getAdminId(req), {
    reason,
  });
  sendSuccess(res, {
    message: "Provider application rejected",
    data: { provider },
  });
}

export async function suspendAdminProvider(req: Request, res: Response): Promise<void> {
  const { note } = parseWithSchema(
    providerReviewNoteSchema,
    req.body ?? {},
    "Invalid suspension payload.",
  );
  const provider = await reviewProvider(String(req.params.id), "suspend", getAdminId(req), {
    note,
  });
  sendSuccess(res, {
    message: "Provider listing suspended",
    data: { provider },
  });
}

export async function reactivateAdminProvider(req: Request, res: Response): Promise<void> {
  const { note } = parseWithSchema(
    providerReviewNoteSchema,
    req.body ?? {},
    "Invalid reactivation payload.",
  );
  const provider = await reviewProvider(String(req.params.id), "reactivate", getAdminId(req), {
    note,
  });
  sendSuccess(res, {
    message: "Provider listing reactivated",
    data: { provider },
  });
}
