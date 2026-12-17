import type { Filter } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import type { ApprovalStatus, UserDocument, UserProfile } from "../user/user.interface.js";
import {
  findUserById,
  toUserProfile,
  updateUserById,
  usersCollection,
} from "../user/user.service.js";

export async function listOperators(
  status: ApprovalStatus | "all",
): Promise<UserProfile[]> {
  const filter: Filter<UserDocument> = { role: "operator" };
  if (status !== "all") {
    filter.approvalStatus = status;
  }

  const users = await usersCollection()
    .find(filter)
    .sort({ createdAt: -1 })
    .toArray();

  return users.map(toUserProfile);
}

export async function setOperatorApprovalStatus(
  userId: string,
  status: ApprovalStatus,
): Promise<UserProfile> {
  const user = await findUserById(userId);
  if (!user) {
    throw new ApiError(404, "User not found.");
  }

  if (user.role !== "operator") {
    throw new ApiError(400, "User is not a doctor/clinic operator account.");
  }

  const updated = await updateUserById(userId, { approvalStatus: status });
  if (!updated) {
    throw new ApiError(404, "User not found.");
  }

  return toUserProfile(updated);
}
