import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { brandConfig } from "./brands.js";

afterEach(() => { delete process.env.BRAND_CONFIG; });

test("unknown brands get permissive defaults", () => {
  const c = brandConfig("Nobody");
  assert.equal(c.tone, "formal"); assert.equal(c.languages, "any");
  assert.deepEqual(Object.values(c.allowedActions), [true, true, true, true]);
});
test("built-in tone override", () => assert.equal(brandConfig("Snitch").tone, "friendly"));
test("environment override merges with the defaults", () => {
  process.env.BRAND_CONFIG = JSON.stringify({ Plum: { allowedActions: { prepaid: false }, languages: ["en", "hi"] } });
  const c = brandConfig("Plum");
  assert.equal(c.allowedActions.prepaid, false); assert.equal(c.allowedActions.rto, true);
  assert.deepEqual(c.languages, ["en", "hi"]);
});
test("bad JSON is ignored", () => {
  process.env.BRAND_CONFIG = "{not json";
  assert.equal(brandConfig("Plum").tone, "formal");
});