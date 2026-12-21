import { ApiError } from "../../utils/ApiError.js";
import type { Filter } from "mongodb";
import type {
  AccountType,
  ApprovalStatus,
  Role,
  UserDocument,
} from "../user/user.interface.js";

export interface UserRoleUpdateFields {
  role: Role;
  accountType: AccountType;
  approvalStatus: ApprovalStatus;
}

/**
 * Derives the account fields that must stay consistent when an administrator
 * changes a user's role. Operator accounts still require approval, while
 * patient and admin accounts are approved immediately.
 */
export function buildRoleUpdateFields(role: Role): UserRoleUpdateFields {
  if (role === "operator") {
    return { role: "operator", accountType: "doctor", approvalStatus: "pending" };
  }
  if (role === "admin") {
    return { role: "admin", accountType: "patient", approvalStatus: "approved" };
  }
  return { role: "user", accountType: "patient", approvalStatus: "approved" };
}

/**
 * Prevents an administrator from changing their own role. Role changes are
 * only available to admins, and self-modification could otherwise remove the
 * acting admin's access immediately.
 */
export function assertNotSelfRoleChange(
  actorId: string | undefined,
  targetId: string,
): void {
  if (actorId && actorId.toLowerCase() === targetId.toLowerCase()) {
    throw new ApiError(400, "You cannot change your own role.");
  }
}

export function assertNotLastAdminDemotion(
  currentRole: Role,
  nextRole: Role,
  activeAdminCount: number,
): void {
  if (
    currentRole === "admin" &&
    nextRole !== "admin" &&
    activeAdminCount <= 1
  ) {
    throw new ApiError(400, "At least one administrator account must remain.");
  }
}

export function buildActiveAdminFilter(): Filter<UserDocument> {
  return {
    role: "admin",
    $or: [
      { approvalStatus: "approved" },
      { approvalStatus: { $exists: false } },
    ],
  };
}

/**
 * Demoting an operator must revoke any provider profile they own so it cannot
 * remain publicly visible after the account loses operator access.
 */
export function shouldRevokeOwnedProvider(
  currentRole: Role,
  nextRole: Role,
): boolean {
  return currentRole === "operator" && nextRole !== "operator";
}
