import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { renderAny, _clearTranslationCache } from "./translate.js";

beforeEach(() => _clearTranslationCache());

test("hand-written languages never call the LLM", async () => {
  const r = await renderAny("done_slot", "hi", { slot: "X" }, async () => { throw new Error("called"); });
  assert.equal(r.translated, false);
  assert.ok(r.text.includes("X"));
});

test("other languages are translated and placeholders are filled", async () => {
  const r = await renderAny("done_slot", "bn", { slot: "2026-12-28 evening" },
    async () => "নিশ্চিত। {slot} এ ডেলিভারি হবে। ধন্যবাদ!");
  assert.equal(r.translated, true);
  assert.ok(r.text.includes("2026-12-28 evening") && !r.text.includes("{"));
});

test("a translation that drops a placeholder falls back to English", async () => {
  const r = await renderAny("done_slot", "bn", { slot: "S" }, async () => "ধন্যবাদ");
  assert.equal(r.ok, false);
  assert.ok(r.text.startsWith("Confirmed."));
});

test("LLM failure falls back to English", async () => {
  const r = await renderAny("done_slot", "bn", { slot: "S" }, async () => { throw new Error("down"); });
  assert.equal(r.ok, false);
});