// yes.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isYes } from "./yes.js";

test("confirmation phrases used by customers", () => {
  for (const s of ["Yes, correct", "Haan sahi hai", "हाँ, सही है", "ஆம், சரி", "YES", "ok."]) assert.ok(isYes(s), s);
});
test("anything with a correction or a no is not a yes", () => {
  for (const s of ["yes but not tomorrow", "haan kal subah", "no", "nahi", "नहीं", "இல்லை", "wrong address"]) assert.ok(!isYes(s), s);
});