import assert from "node:assert/strict";
import test from "node:test";
import {
  buildActiveAdminFilter,
  assertNotLastAdminDemotion,
  assertNotSelfRoleChange,
  buildRoleUpdateFields,
  shouldRevokeOwnedProvider,
} from "./admin.role.js";
import {
  adminUserRoleSchema,
  listUsersQuerySchema,
  updateUserRoleSchema,
} from "./admin.validation.js";

test("admin role validation accepts only supported roles", () => {
  for (const role of ["admin", "operator", "user"]) {
    assert.equal(adminUserRoleSchema.safeParse(role).success, true, role);
    assert.deepEqual(updateUserRoleSchema.parse({ role }), { role });
  }
  for (const role of ["superadmin", "doctor", "patient", "", null, undefined]) {
    assert.equal(
      updateUserRoleSchema.safeParse({ role }).success,
      false,
      `${String(role)} should be rejected`,
    );
  }
});

test("admin role updates reject extra or protected fields", () => {
  for (const extraField of [
    "email",
    "accountType",
    "approvalStatus",
    "emailVerified",
    "name",
    "id",
  ]) {
    assert.equal(
      updateUserRoleSchema.safeParse({
        role: "operator",
        [extraField]: "attacker-controlled",
      }).success,
      false,
      `${extraField} should be rejected`,
    );
  }
  assert.equal(updateUserRoleSchema.safeParse({}).success, false);
});

test("admin user list query defaults to all roles and validates role filters", () => {
  assert.deepEqual(listUsersQuerySchema.parse({}), { role: "all" });
  for (const role of ["admin", "operator", "user", "all"]) {
    assert.deepEqual(listUsersQuerySchema.parse({ role }), { role });
  }
  assert.equal(listUsersQuerySchema.safeParse({ role: "patient" }).success, false);
});

test("role changes keep account type and approval state consistent", () => {
  assert.deepEqual(buildRoleUpdateFields("operator"), {
    role: "operator",
    accountType: "doctor",
    approvalStatus: "pending",
  });
  assert.deepEqual(buildRoleUpdateFields("admin"), {
    role: "admin",
    accountType: "patient",
    approvalStatus: "approved",
  });
  assert.deepEqual(buildRoleUpdateFields("user"), {
    role: "user",
    accountType: "patient",
    approvalStatus: "approved",
  });
});

test("administrators cannot change their own role", () => {
  assert.doesNotThrow(() =>
    assertNotSelfRoleChange("507f1f77bcf86cd799439011", "507f1f77bcf86cd799439012"),
  );
  assert.throws(
    () =>
      assertNotSelfRoleChange(
        "507f1f77bcf86cd799439011",
        "507F1F77BCF86CD799439011",
      ),
    /cannot change your own role/i,
  );
});

  test("the last active administrator cannot be demoted", () => {
    assert.throws(
      () => assertNotLastAdminDemotion("admin", "user", 1),
      /at least one administrator/i,
    );
    assert.doesNotThrow(() =>
      assertNotLastAdminDemotion("admin", "operator", 2),
    );
    assert.doesNotThrow(() =>
      assertNotLastAdminDemotion("user", "admin", 1),
    );
  });

test("active administrator counting excludes pending and rejected admins", () => {
  assert.deepEqual(buildActiveAdminFilter(), {
    role: "admin",
    $or: [
      { approvalStatus: "approved" },
      { approvalStatus: { $exists: false } },
    ],
  });
});

test("demoting an operator revokes the owned provider profile", () => {
  assert.equal(shouldRevokeOwnedProvider("operator", "user"), true);
  assert.equal(shouldRevokeOwnedProvider("operator", "admin"), true);
  assert.equal(shouldRevokeOwnedProvider("operator", "operator"), false);
  assert.equal(shouldRevokeOwnedProvider("user", "operator"), false);
  assert.equal(shouldRevokeOwnedProvider("admin", "user"), false);
});
