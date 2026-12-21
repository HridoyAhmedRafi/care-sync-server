import { ObjectId, type Filter } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { getMongoClient } from "../../config/database.js";
import type {
  ApprovalStatus,
  Role,
  UserDocument,
  UserProfile,
} from "../user/user.interface.js";
import {
  findUserById,
  toUserProfile,
  updateUserById,
  usersCollection,
} from "../user/user.service.js";
import { syncProviderWithOperatorStatus } from "../provider/provider.service.js";
import {
  buildActiveAdminFilter,
  assertNotLastAdminDemotion,
  assertNotSelfRoleChange,
  buildRoleUpdateFields,
  shouldRevokeOwnedProvider,
} from "./admin.role.js";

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

export async function listUsers(role: Role | "all"): Promise<UserProfile[]> {
  const filter: Filter<UserDocument> =
    role === "user"
      ? // Legacy user records without an explicit role are treated as patients.
        ({
          $or: [{ role: "user" }, { role: { $exists: false } }, { role: null }],
        } as Filter<UserDocument>)
      : role === "all"
        ? {}
        : { role };

  const users = await usersCollection()
    .find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .toArray();

  return users.map(toUserProfile);
}

export async function setUserRole(
  userId: string,
  role: Role,
  adminId?: string,
): Promise<UserProfile> {
  const user = await findUserById(userId);
  if (!user) {
    throw new ApiError(404, "User not found.");
  }

  const targetId =
    typeof user._id === "string" ? user._id : user._id.toHexString();
  assertNotSelfRoleChange(adminId, targetId);

  const currentRole = user.role ?? "user";
  if (currentRole === role) {
    throw new ApiError(400, "User already has this role.");
  }

  const updates = buildRoleUpdateFields(role);
  let updated: UserDocument | null = null;

  if (currentRole === "admin" && role !== "admin") {
    const session = getMongoClient().startSession();
    try {
      await session.withTransaction(async () => {
        const adminCount = await usersCollection().countDocuments(
          buildActiveAdminFilter(),
          { session },
        );
        assertNotLastAdminDemotion(currentRole, role, adminCount);
        updated = await usersCollection().findOneAndUpdate(
          { _id: new ObjectId(targetId), role: "admin" },
          { $set: { ...updates, updatedAt: new Date() } },
          { returnDocument: "after", session },
        );
      });
    } finally {
      await session.endSession();
    }
  } else {
    updated = await updateUserById(targetId, updates);
  }
  if (!updated) {
    throw new ApiError(404, "User not found.");
  }

  // A demoted operator must no longer have a publicly visible provider profile.
  if (shouldRevokeOwnedProvider(currentRole, role)) {
    const ownerId =
      typeof user._id === "string" ? new ObjectId(user._id) : user._id;
    await syncProviderWithOperatorStatus(ownerId, "rejected", adminId);
  }

  return toUserProfile(updated);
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
