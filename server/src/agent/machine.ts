import type { Action, Ctx, Intent, ReplyKey, State, StepResult } from "./types.js";

export function step(state: State, intent: Intent, ctx: Ctx): StepResult {
  const lang = intent.language && intent.language !== "unknown" ? intent.language : ctx.lang;

  const out = (
    s: State, key: ReplyKey, params: Record<string, string> = {},
    actions: Action[] = [], c: Partial<Ctx> = {},
  ): StepResult => ({ state: s, reply: { key, params }, actions, ctx: { lang, ...c } });

  const returnOrder = () =>
    out("closed", "done_rto", {}, [{ type: "confirm_rto" }, { type: "mark_closed", reason: "refused" }]);

  if (intent.intent === "abuse")
    return out("closed", "close_polite", {}, [{ type: "mark_closed", reason: "abuse" }]);
  if (intent.intent === "ask_refund")
    return out(state, "cannot_promise", {}, [{ type: "escalate_human", reason: "refund_or_discount_request" }]);

  // "Don't want it" / "never ordered": confirm once, then RTO. Insisting counts as confirming.
  if (intent.intent === "refuse" || intent.intent === "not_ordered")
    return state === "confirming_rto" ? returnOrder() : out("confirming_rto", "confirm_rto");

  if (intent.intent === "offtopic") {
    const n = ctx.clarifyCount + 1;
    if (n >= 3) return out(state, "handoff", {}, [{ type: "escalate_human", reason: "offtopic_3x" }], { clarifyCount: n });
    return out(state, "redirect", { awb: ctx.awb }, [], { clarifyCount: n });
  }

  switch (state) {
    case "start":
    case "awaiting_slot": {
      if (intent.intent === "switch_prepaid" && ctx.canPrepaid)
        return out("confirming_prepaid", "confirm_prepaid");
      const date = intent.slot_date ?? ctx.pendingSlot?.date ?? null;
      if (intent.intent === "give_slot" && date) {
        if (!ctx.validDates.includes(date))
          return out("awaiting_slot", "slot_range", { dates: ctx.validDates.join(", ") });
        const window = intent.slot_window ?? ctx.pendingSlot?.window ?? null;
        if (!window)
          return out("awaiting_slot", "ask_window", { date }, [], { pendingSlot: { date, window: null } });
        return out("confirming_slot", "confirm_slot", { slot: `${date} ${window}` }, [],
          { pendingSlot: { date, window }, clarifyCount: 0 });
      }
      const n = ctx.clarifyCount + 1;
      if (n >= 3)
        return out("awaiting_slot", "handoff", {}, [{ type: "escalate_human", reason: "unclear_3x" }], { clarifyCount: n });
      if (ctx.pendingSlot?.date && !ctx.pendingSlot.window)
        return out("awaiting_slot", "ask_window", { date: ctx.pendingSlot.date }, [], { clarifyCount: n });
      return out("awaiting_slot", "ask_slot", {}, [], { clarifyCount: n });
    }

    case "confirming_prepaid": {
      if (intent.intent === "yes") return out("done", "done_prepaid", {}, [{ type: "switch_prepaid" }]);
      if (intent.intent === "give_slot") return step("awaiting_slot", intent, ctx);
      return out("awaiting_slot", "ask_slot");
    }

    case "confirming_slot": {
      const s = ctx.pendingSlot;
      if (intent.intent === "yes" && s && s.window)
        return out("done", "done_slot", { slot: `${s.date} ${s.window}` },
          [{ type: "schedule_reattempt", date: s.date, window: s.window }]);
      if (intent.intent === "give_slot") return step("awaiting_slot", intent, ctx);
      return out("awaiting_slot", "ask_slot", {}, [], { pendingSlot: undefined });
    }

    case "confirming_rto": {
      if (intent.intent === "yes") return returnOrder();
      if (intent.intent === "give_slot") return step("awaiting_slot", intent, ctx);
      return out("awaiting_slot", "ask_slot");
    }

    default:
      return out(state, "close_polite");
  }
}