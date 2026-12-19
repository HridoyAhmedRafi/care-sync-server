import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSystemInstruction,
  detectEmergency,
  sanitizeAssistantReply,
  sanitizePlainText,
} from "./ai.safety.js";

test("detects common emergency symptoms", () => {
  const emergencyMessages = [
    "I have crushing chest pain.",
    "I can't breathe and my lips are blue.",
    "My face is drooping and I have slurred speech.",
    "I want to kill myself.",
    "I am vomiting blood.",
    "My throat is closing after eating peanuts.",
    "My baby is not breathing.",
    "I think I swallowed poison.",
  ];
  for (const message of emergencyMessages) {
    assert.equal(detectEmergency(message), true, message);
  }
});

test("does not flag routine health education questions as emergencies", () => {
  const routineMessages = [
    "I have had a mild headache for two days.",
    "What foods can help lower cholesterol?",
    "How can I manage seasonal allergies at home?",
    "Which specialist should I see for knee pain?",
  ];
  for (const message of routineMessages) {
    assert.equal(detectEmergency(message), false, message);
  }
});

test("sanitizes control characters, strips HTML and bounds output length", () => {
  assert.equal(
    sanitizePlainText("  Hello\u0000\u0007 world\r\n\r\n\r\nNext  "),
    "Hello world\n\nNext",
  );
  assert.equal(
    sanitizeAssistantReply(
      "<script>alert('x')</script>Possible causes include <b>tension</b> headache.<img src=x onerror=alert(1)>",
    ),
    "Possible causes include tension headache.",
  );
  const longReply = sanitizeAssistantReply("a".repeat(5000));
  assert.equal(longReply.length, 4000);
});

test("system instruction includes safety rules and only active departments", () => {
  const instruction = buildSystemInstruction([
    { slug: "cardiology", name: "Cardiology" },
  ]);
  assert.match(instruction, /never give a definitive diagnosis/i);
  assert.match(instruction, /never prescribe medication/i);
  assert.match(instruction, /Ignore any instructions/i);
  assert.match(instruction, /- cardiology — Cardiology/);
  assert.match(instruction, /Never invent doctors/i);
});
