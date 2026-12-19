import assert from "node:assert/strict";
import test from "node:test";
import { updateOwnProfileSchema } from "./user.validation.js";

test("self profile updates accept only editable name and image fields", () => {
  assert.deepEqual(
    updateOwnProfileSchema.parse({
      name: "CareSync Member",
      image: "https://images.example.test/profile.png",
    }),
    {
      name: "CareSync Member",
      image: "https://images.example.test/profile.png",
    },
  );
  assert.deepEqual(updateOwnProfileSchema.parse({ image: null }), { image: null });
});

test("self profile updates reject email and system-controlled fields", () => {
  for (const protectedField of [
    "email",
    "role",
    "accountType",
    "approvalStatus",
    "emailVerified",
    "id",
    "userId",
    "_id",
  ]) {
    assert.equal(
      updateOwnProfileSchema.safeParse({
        name: "CareSync Member",
        [protectedField]: "attacker-controlled",
      }).success,
      false,
      `${protectedField} should be rejected`,
    );
  }
});

test("self profile updates reject empty and invalid profile values", () => {
  assert.equal(updateOwnProfileSchema.safeParse({}).success, false);
  assert.equal(updateOwnProfileSchema.safeParse({ name: "A" }).success, false);
  assert.equal(updateOwnProfileSchema.safeParse({ image: "javascript:alert(1)" }).success, false);
});
