import { test } from "node:test";
import assert from "node:assert/strict";
import { detectWindow } from "./window.js";

test("window words in several languages", () => {
  assert.equal(detectWindow("subhah"), "morning");
  assert.equal(detectWindow("शाम को"), "evening");
  assert.equal(detectWindow("மாலை"), "evening");
  assert.equal(detectWindow("hello"), null);
});