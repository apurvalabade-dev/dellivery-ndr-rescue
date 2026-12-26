import { test } from "node:test";
import assert from "node:assert/strict";
import { step } from "./machine.js";
import type { Ctx, Intent } from "./types.js";

const ctx: Ctx = {
  awb: "A1", lang: "en", clarifyCount: 0,
  validDates: ["2026-12-26", "2026-12-28", "2026-12-29"], // 27th is a Sunday
};
const base: Intent = { language: "en", intent: "unclear", slot_date: null, slot_window: null };
const slot: Intent = { ...base, intent: "give_slot", slot_date: "2026-12-28", slot_window: "evening" };

test("slot then YES schedules exactly one reattempt, nothing before", () => {
  const a = step("awaiting_slot", slot, ctx);
  assert.equal(a.state, "confirming_slot");
  assert.equal(a.actions.length, 0);
  const b = step("confirming_slot", { ...base, intent: "yes" }, { ...ctx, ...a.ctx } as Ctx);
  assert.deepEqual(b.actions, [{ type: "schedule_reattempt", date: "2026-12-28", window: "evening" }]);
});

test("missing time window is asked, not guessed", () => {
  const r = step("awaiting_slot", { ...slot, slot_window: null }, ctx);
  assert.equal(r.reply.key, "ask_window");
  assert.equal(r.actions.length, 0);
});

test("Sunday, past and too-far dates are rejected", () => {
  for (const d of ["2026-12-27", "2026-12-20", "2027-01-05"]) {
    const r = step("awaiting_slot", { ...slot, slot_date: d }, ctx);
    assert.equal(r.reply.key, "slot_range", d);
    assert.equal(r.actions.length, 0);
  }
});

test("refund request never promises and escalates", () => {
  const r = step("awaiting_slot", { ...base, intent: "ask_refund" }, ctx);
  assert.equal(r.reply.key, "cannot_promise");
  assert.equal(r.actions[0].type, "escalate_human");
});

test("abuse closes politely", () => {
  assert.equal(step("awaiting_slot", { ...base, intent: "abuse" }, ctx).state, "closed");
});

test("'not ordered' goes to a human, never straight to RTO", () => {
  const r = step("awaiting_slot", { ...base, intent: "not_ordered" }, ctx);
  assert.equal(r.actions[0].type, "escalate_human");
  assert.ok(!r.actions.some((a) => a.type === "mark_closed"));
});

test("three unclear replies hand off", () => {
  const r = step("awaiting_slot", base, { ...ctx, clarifyCount: 2 });
  assert.equal(r.reply.key, "handoff");
});

test("unknown language keeps the previous one", () => {
  const r = step("awaiting_slot", { ...base, language: "unknown" }, { ...ctx, lang: "bn" });
  assert.equal(r.ctx.lang, "bn");
});