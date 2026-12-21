import type { Filter, ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import type {
  ProviderDocument,
  VerificationStatus,
} from "./provider.interface.js";

export type ProviderReviewAction =
  | "approve"
  | "reject"
  | "suspend"
  | "reactivate";

export type OperatorProviderSyncStatus = "approved" | "rejected";

export interface OperatorProviderSyncDecision {
  verificationStatus: VerificationStatus;
  isActive: boolean;
  shouldWrite: boolean;
  note: string | null;
}

const ALLOWED_TRANSITIONS: Record<ProviderReviewAction, VerificationStatus[]> = {
  approve: ["pending", "rejected"],
  reject: ["pending"],
  suspend: ["approved"],
  reactivate: ["suspended"],
};

const OPERATOR_APPROVAL_SYNC_STATUSES: VerificationStatus[] = [
  "pending",
  "rejected",
];

export function assertProviderTransition(
  current: VerificationStatus,
  action: ProviderReviewAction,
): void {
  if (!ALLOWED_TRANSITIONS[action].includes(current)) {
    const messages: Record<ProviderReviewAction, string> = {
      approve:
        current === "approved"
          ? "This provider is already approved."
          : "Suspended providers must be reactivated instead of approved.",
      reject:
        current === "approved"
          ? "Approved providers must be suspended instead of rejected."
          : "Only pending applications can be rejected.",
      suspend:
        current === "suspended"
          ? "This provider is already suspended."
          : "Only approved providers can be suspended.",
      reactivate: "Only suspended providers can be reactivated.",
    };
    throw new ApiError(400, messages[action]);
  }
}

/**
 * Decides how an operator account decision should affect the owned provider.
 * Suspended providers are intentionally left untouched so only the dedicated
 * provider reactivation endpoint can restore them.
 */
export function decideOperatorProviderSync(
  current: VerificationStatus | null,
  operatorStatus: OperatorProviderSyncStatus,
): OperatorProviderSyncDecision | null {
  if (current === null) return null;

  if (operatorStatus === "approved") {
    if (current === "suspended") {
      return {
        verificationStatus: "suspended",
        isActive: false,
        shouldWrite: false,
        note: null,
      };
    }
    if (current === "approved") {
      return {
        verificationStatus: "approved",
        isActive: true,
        shouldWrite: false,
        note: null,
      };
    }
    return {
      verificationStatus: "approved",
      isActive: true,
      shouldWrite: true,
      note: "Synced from operator account approval",
    };
  }

  return {
    verificationStatus: "rejected",
    isActive: false,
    shouldWrite: true,
    note: "Synced from operator account rejection",
  };
}

/**
 * Operator approval only synchronizes providers that are still pending or
 * rejected. The conditional filter also protects against a concurrent
 * suspension occurring between the initial read and this update.
 */
export function buildOperatorProviderApprovalFilter(
  ownerId: ObjectId,
): Filter<ProviderDocument> {
  return {
    ownerId,
    verificationStatus: { $in: OPERATOR_APPROVAL_SYNC_STATUSES },
  };
}
