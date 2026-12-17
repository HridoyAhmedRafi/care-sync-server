import { ObjectId } from "mongodb";
import { ApiError } from "./ApiError.js";

const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/;

export function isObjectIdString(value: string): boolean {
  return OBJECT_ID_PATTERN.test(value);
}

export function toObjectId(value: string, notFoundMessage = "Resource not found."): ObjectId {
  if (!isObjectIdString(value)) {
    throw new ApiError(404, notFoundMessage);
  }
  return new ObjectId(value);
}

export function toObjectIdOrNull(value: string | undefined | null): ObjectId | null {
  if (!value || !isObjectIdString(value)) return null;
  return new ObjectId(value);
}
