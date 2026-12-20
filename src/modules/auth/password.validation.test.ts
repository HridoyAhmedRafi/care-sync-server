import assert from "node:assert/strict";
import test from "node:test";
import {
  getSignupPasswordError,
  isValidSignupPassword,
  signupPasswordSchema,
} from "./password.validation.js";

test("signup password requires at least 6 characters, one uppercase and one lowercase letter", () => {
  assert.equal(isValidSignupPassword("Abc123"), true);
  assert.equal(isValidSignupPassword("aBcDeF"), true);
  assert.equal(isValidSignupPassword("A1b2C3"), true);
});

test("signup password rejects passwords shorter than 6 characters", () => {
  assert.match(getSignupPasswordError("Abc12") ?? "", /at least 6 characters/i);
  assert.equal(isValidSignupPassword("Ab1"), false);
  assert.equal(isValidSignupPassword(""), false);
  assert.equal(isValidSignupPassword(undefined), false);
});

test("signup password rejects passwords without uppercase or lowercase letters", () => {
  assert.match(getSignupPasswordError("abcdef") ?? "", /uppercase/i);
  assert.match(getSignupPasswordError("ABCDEF") ?? "", /lowercase/i);
  assert.equal(isValidSignupPassword("abc123"), false);
  assert.equal(isValidSignupPassword("ABC123"), false);
});

test("signup password does not require digits or symbols", () => {
  assert.equal(isValidSignupPassword("Abcdef"), true);
  assert.equal(signupPasswordSchema.safeParse("Abcdef").success, true);
});

test("signup password schema reports the first policy violation", () => {
  const result = signupPasswordSchema.safeParse("abcdef");
  assert.equal(result.success, false);
  if (!result.success) {
    assert.match(result.error.issues[0]?.message ?? "", /uppercase/i);
  }
});
