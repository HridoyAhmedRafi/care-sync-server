import assert from "node:assert/strict";
import test from "node:test";
import {
  SUPPORT_TICKET_MAX_MESSAGE_LENGTH,
  createSupportTicketSchema,
} from "./support.validation.js";

test("accepts a valid support ticket and trims text fields", () => {
  const result = createSupportTicketSchema.safeParse({
    name: "  Alex Morgan  ",
    email: "  alex@example.test  ",
    subject: "  Appointment question  ",
    message: "  I need help rescheduling my appointment next week.  ",
  });

  assert.equal(result.success, true);
  if (result.success) {
    assert.deepEqual(result.data, {
      name: "Alex Morgan",
      email: "alex@example.test",
      subject: "Appointment question",
      message: "I need help rescheduling my appointment next week.",
    });
  }
});

test("rejects invalid and incomplete support ticket payloads", () => {
  const valid = {
    name: "Alex Morgan",
    email: "alex@example.test",
    subject: "Appointment question",
    message: "I need help rescheduling my appointment next week.",
  };

  assert.equal(
    createSupportTicketSchema.safeParse({ ...valid, email: "not-an-email" }).success,
    false,
  );
  assert.equal(
    createSupportTicketSchema.safeParse({ ...valid, name: "A" }).success,
    false,
  );
  assert.equal(
    createSupportTicketSchema.safeParse({ ...valid, subject: "Hi" }).success,
    false,
  );
  assert.equal(
    createSupportTicketSchema.safeParse({ ...valid, message: "Too short" }).success,
    false,
  );
  assert.equal(
    createSupportTicketSchema.safeParse({
      ...valid,
      message: "a".repeat(SUPPORT_TICKET_MAX_MESSAGE_LENGTH + 1),
    }).success,
    false,
  );
  assert.equal(
    createSupportTicketSchema.safeParse({ ...valid, status: "closed" }).success,
    false,
  );
});
