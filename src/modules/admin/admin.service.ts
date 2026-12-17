import { ObjectId, type Filter } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import type { ApprovalStatus, UserDocument, UserProfile } from "../user/user.interface.js";
import {
  findUserById,
  toUserProfile,
  updateUserById,
  usersCollection,
} from "../user/user.service.js";
import { syncProviderWithOperatorStatus } from "../provider/provider.service.js";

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
  adminId?: string,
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

  // Keep any existing provider profile in sync with the operator account decision.
  if (status === "approved" || status === "rejected") {
    const ownerId =
      typeof user._id === "string" ? new ObjectId(user._id) : user._id;
    await syncProviderWithOperatorStatus(ownerId, status, adminId);
  }

  return toUserProfile(updated);
}
