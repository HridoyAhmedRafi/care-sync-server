import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  createOperatorSlot,
  createOperatorSlotsBulk,
  deleteOperatorSlot,
  listOperatorSlots,
  setOperatorSlotBlocked,
  updateOperatorSlot,
} from "./slot.service.js";
import {
  createSlotsBulkSchema,
  createSlotSchema,
  operatorSlotListQuerySchema,
  updateSlotSchema,
} from "./slot.validation.js";

function getOwnerId(req: Request): ObjectId {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }
  return new ObjectId(req.authUser.id);
}

export async function getOperatorSlots(
  req: Request,
  res: Response,
): Promise<void> {
  const query = parseWithSchema(
    operatorSlotListQuerySchema,
    req.query,
    "Invalid slot filter parameters.",
  );
  const result = await listOperatorSlots(getOwnerId(req), query);
  sendSuccess(res, {
    message: "Slots retrieved successfully",
    data: result,
  });
}

export async function postOperatorSlot(
  req: Request,
  res: Response,
): Promise<void> {
  const input = parseWithSchema(
    createSlotSchema,
    req.body,
    "Invalid slot data.",
  );
  const slot = await createOperatorSlot(getOwnerId(req), input);
  sendSuccess(res, {
    statusCode: 201,
    message: "Slot created successfully",
    data: { slot },
  });
}

export async function postOperatorSlotsBulk(
  req: Request,
  res: Response,
): Promise<void> {
  const input = parseWithSchema(
    createSlotsBulkSchema,
    req.body,
    "Invalid bulk slot data.",
  );
  const slots = await createOperatorSlotsBulk(getOwnerId(req), input);
  sendSuccess(res, {
    statusCode: 201,
    message: `${slots.length} slot${slots.length === 1 ? "" : "s"} created successfully`,
    data: { slots, count: slots.length },
  });
}

export async function patchOperatorSlot(
  req: Request,
  res: Response,
): Promise<void> {
  const input = parseWithSchema(
    updateSlotSchema,
    req.body,
    "Invalid slot update data.",
  );
  const slot = await updateOperatorSlot(
    getOwnerId(req),
    String(req.params.id),
    input,
  );
  sendSuccess(res, {
    message: "Slot updated successfully",
    data: { slot },
  });
}

export async function removeOperatorSlot(
  req: Request,
  res: Response,
): Promise<void> {
  const slotId = String(req.params.id);
  await deleteOperatorSlot(getOwnerId(req), slotId);
  sendSuccess(res, {
    message: "Slot deleted successfully",
    data: { id: slotId },
  });
}

export async function blockOperatorSlot(
  req: Request,
  res: Response,
): Promise<void> {
  const slot = await setOperatorSlotBlocked(
    getOwnerId(req),
    String(req.params.id),
    true,
  );
  sendSuccess(res, {
    message: "Slot blocked successfully",
    data: { slot },
  });
}

export async function unblockOperatorSlot(
  req: Request,
  res: Response,
): Promise<void> {
  const slot = await setOperatorSlotBlocked(
    getOwnerId(req),
    String(req.params.id),
    false,
  );
  sendSuccess(res, {
    message: "Slot unblocked successfully",
    data: { slot },
  });
}
