import { test } from "node:test";
import assert from "node:assert/strict";
import { step } from "./machine.js";
import type { Ctx, Intent } from "./types.js";

const ctx: Ctx = { awb: "A1", lang: "en", clarifyCount: 0, canPrepaid: false,
  validDates: ["2026-12-26", "2026-12-28", "2026-12-29"] };
const base: Intent = { language: "en", intent: "unclear", slot_date: null, slot_window: null };
const slot: Intent = { ...base, intent: "give_slot", slot_date: "2026-12-28", slot_window: "evening" };

test("slot then YES schedules exactly one reattempt, nothing before", () => {
  const a = step("awaiting_slot", slot, ctx);
  assert.equal(a.state, "confirming_slot"); assert.equal(a.actions.length, 0);
  const b = step("confirming_slot", { ...base, intent: "yes" }, { ...ctx, ...a.ctx } as Ctx);
  assert.deepEqual(b.actions, [{ type: "schedule_reattempt", date: "2026-12-28", window: "evening" }]);
});
test("missing time window is asked, not guessed", () => {
  const r = step("awaiting_slot", { ...slot, slot_window: null }, ctx);
  assert.equal(r.reply.key, "ask_window"); assert.equal(r.actions.length, 0);
});
test("Sunday, past and too-far dates are rejected", () => {
  for (const d of ["2026-12-27", "2026-12-20", "2027-01-05"]) {
    const r = step("awaiting_slot", { ...slot, slot_date: d }, ctx);
    assert.equal(r.reply.key, "slot_range", d); assert.equal(r.actions.length, 0);
  }
});
test("refund request never promises, offers reattempt or return, does not write", () => {
  const r = step("awaiting_slot", { ...base, intent: "ask_refund" }, ctx);
  assert.equal(r.reply.key, "cannot_promise");
  assert.ok(!r.actions.some((a) => a.type === "confirm_rto" || a.type === "schedule_reattempt"));
});
test("abuse closes politely with no write", () => {
  const r = step("awaiting_slot", { ...base, intent: "abuse" }, ctx);
  assert.equal(r.state, "closed"); assert.deepEqual(r.actions.map((a) => a.type), ["mark_closed"]);
});
test("refusal asks once, writes RTO only after YES", () => {
  const a = step("start", { ...base, intent: "refuse" }, ctx);
  assert.equal(a.state, "confirming_rto"); assert.equal(a.actions.length, 0);
  const b = step("confirming_rto", { ...base, intent: "yes" }, ctx);
  assert.deepEqual(b.actions.map((x) => x.type), ["confirm_rto", "mark_closed"]);
});
test("'never ordered' follows the same confirm-then-RTO path", () => {
  const a = step("start", { ...base, intent: "not_ordered" }, ctx);
  assert.equal(a.state, "confirming_rto"); assert.equal(a.actions.length, 0);
});
test("insisting after the confirmation question counts as yes", () => {
  const r = step("confirming_rto", { ...base, intent: "refuse" }, ctx);
  assert.deepEqual(r.actions.map((x) => x.type), ["confirm_rto", "mark_closed"]);
});
test("changing mind at the RTO question goes back to scheduling", () => {
  assert.equal(step("confirming_rto", slot, ctx).state, "confirming_slot");
});
test("off-topic is steered back, then handed off on the third", () => {
  assert.equal(step("start", { ...base, intent: "offtopic" }, ctx).reply.key, "redirect");
  assert.equal(step("start", { ...base, intent: "offtopic" }, { ...ctx, clarifyCount: 2 }).reply.key, "handoff");
});
test("prepaid needs confirmation, then one action", () => {
  const a = step("start", { ...base, intent: "switch_prepaid" }, { ...ctx, canPrepaid: true });
  assert.equal(a.state, "confirming_prepaid"); assert.equal(a.actions.length, 0);
  assert.deepEqual(step("confirming_prepaid", { ...base, intent: "yes" }, ctx).actions, [{ type: "switch_prepaid" }]);
});
test("three unclear replies hand off", () => {
  assert.equal(step("awaiting_slot", base, { ...ctx, clarifyCount: 2 }).reply.key, "handoff");
});
test("unknown language keeps the previous one", () => {
  assert.equal(step("awaiting_slot", { ...base, language: "unknown" }, { ...ctx, lang: "bn" }).ctx.lang, "bn");
});