import assert from "node:assert/strict";
import test from "node:test";
import { updateOwnProfileSchema } from "./user.validation.js";

test("self profile updates accept only editable name, image, bio and phone fields", () => {
  assert.deepEqual(
    updateOwnProfileSchema.parse({
      name: "CareSync Member",
      image: "https://images.example.test/profile.png",
      bio: "  CareSync patient profile bio  ",
      phone: "  +1 555 0100  ",
    }),
    {
      name: "CareSync Member",
      image: "https://images.example.test/profile.png",
      bio: "CareSync patient profile bio",
      phone: "+1 555 0100",
    },
  );
  assert.deepEqual(updateOwnProfileSchema.parse({ image: null }), { image: null });
  assert.deepEqual(updateOwnProfileSchema.parse({ bio: null, phone: null }), {
    bio: null,
    phone: null,
  });
  assert.deepEqual(updateOwnProfileSchema.parse({ bio: "   ", phone: "" }), {
    bio: null,
    phone: null,
  });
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
  assert.equal(updateOwnProfileSchema.safeParse({ bio: "x".repeat(501) }).success, false);
  assert.equal(updateOwnProfileSchema.safeParse({ phone: "1".repeat(41) }).success, false);
});
