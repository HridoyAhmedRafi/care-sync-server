import assert from "node:assert/strict";
import test from "node:test";
import { ObjectId } from "mongodb";
import {
  assertProviderTransition,
  buildOperatorProviderApprovalFilter,
  decideOperatorProviderSync,
} from "./provider.status.js";
import type { VerificationStatus } from "./provider.interface.js";

test("operator approval only syncs pending and rejected providers to approved", () => {
  for (const status of ["pending", "rejected"] as VerificationStatus[]) {
    assert.deepEqual(decideOperatorProviderSync(status, "approved"), {
      verificationStatus: "approved",
      isActive: true,
      shouldWrite: true,
      note: "Synced from operator account approval",
    });
  }

  assert.deepEqual(decideOperatorProviderSync("approved", "approved"), {
    verificationStatus: "approved",
    isActive: true,
    shouldWrite: false,
    note: null,
  });

  assert.deepEqual(decideOperatorProviderSync("suspended", "approved"), {
    verificationStatus: "suspended",
    isActive: false,
    shouldWrite: false,
    note: null,
  });
});

test("operator approval filter excludes suspended and already-approved providers", () => {
  const ownerId = new ObjectId();
  assert.deepEqual(buildOperatorProviderApprovalFilter(ownerId), {
    ownerId,
    verificationStatus: { $in: ["pending", "rejected"] },
  });
});

test("operator rejection revokes any existing provider listing", () => {
  for (const status of [
    "pending",
    "approved",
    "rejected",
    "suspended",
  ] as VerificationStatus[]) {
    assert.deepEqual(decideOperatorProviderSync(status, "rejected"), {
      verificationStatus: "rejected",
      isActive: false,
      shouldWrite: true,
      note: "Synced from operator account rejection",
    });
  }
});

test("missing provider profiles are a no-op for operator synchronization", () => {
  assert.equal(decideOperatorProviderSync(null, "approved"), null);
  assert.equal(decideOperatorProviderSync(null, "rejected"), null);
});

test("provider review transitions enforce the state machine", () => {
  // Dedicated provider reactivation is only valid from suspended.
  assert.doesNotThrow(() => assertProviderTransition("suspended", "reactivate"));
  for (const status of ["pending", "approved", "rejected"] as VerificationStatus[]) {
    assert.throws(
      () => assertProviderTransition(status, "reactivate"),
      /Only suspended providers can be reactivated/i,
    );
  }

  // Approval only accepts pending or rejected providers; suspended providers
  // must use the dedicated reactivation endpoint.
  for (const status of ["pending", "rejected"] as VerificationStatus[]) {
    assert.doesNotThrow(() => assertProviderTransition(status, "approve"));
  }
  assert.throws(
    () => assertProviderTransition("approved", "approve"),
    /already approved/i,
  );
  assert.throws(
    () => assertProviderTransition("suspended", "approve"),
    /must be reactivated instead of approved/i,
  );

  // Rejection only accepts pending providers.
  assert.doesNotThrow(() => assertProviderTransition("pending", "reject"));
  for (const status of ["approved", "rejected", "suspended"] as VerificationStatus[]) {
    assert.throws(() => assertProviderTransition(status, "reject"));
  }

  // Suspension only accepts approved providers.
  assert.doesNotThrow(() => assertProviderTransition("approved", "suspend"));
  for (const status of ["pending", "rejected", "suspended"] as VerificationStatus[]) {
    assert.throws(() => assertProviderTransition(status, "suspend"));
  }
});
