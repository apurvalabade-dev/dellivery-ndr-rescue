import { test } from "node:test";
import assert from "node:assert/strict";
import { maskPII, extractPincode } from "./mask.js";
import { isOptOut, detectScript } from "./lang.js";

test("masks phones in several formats", () => {
  for (const p of ["9876543210", "+91 98765 43210", "98765-43210", "09876543210"]) {
    assert.ok(!maskPII(`call me on ${p}`).masked.includes("98765"), p);
  }
});
test("masks Devanagari digits", () => {
  assert.ok(!maskPII("९८७६५४३२१०").masked.match(/\d{10}/));
});
test("masks email and pincode, extracts pincode", () => {
  const { masked } = maskPII("a@b.com, Pune 411001");
  assert.ok(!masked.includes("a@b.com") && !masked.includes("411001"));
  assert.equal(extractPincode("Pune 411001"), "411001");
});
test("STOP handling", () => {
  assert.ok(isOptOut("STOP"));
  assert.ok(isOptOut(" stop. "));
  assert.ok(isOptOut("stop messaging me"));
  assert.ok(!isOptOut("please don't stop at the gate, deliver to the flat"));
});
test("script detection", () => {
  assert.equal(detectScript("நாளை வாருங்கள்"), "tamil");
  assert.equal(detectScript("कल आइए"), "devanagari");
  assert.equal(detectScript("kal aana"), "latin");
});