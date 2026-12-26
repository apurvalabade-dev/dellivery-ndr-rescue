import type { Action, Ctx, Intent, ReplyKey, State, StepResult } from "./types.js";

export function step(state: State, intent: Intent, ctx: Ctx): StepResult {
  const lang = intent.language && intent.language !== "unknown" ? intent.language : ctx.lang;

  const out = (
    s: State, key: ReplyKey, params: Record<string, string> = {},
    actions: Action[] = [], c: Partial<Ctx> = {},
  ): StepResult => ({ state: s, reply: { key, params }, actions, ctx: { lang, ...c } });

  // Interrupts that apply in every state
  if (intent.intent === "abuse")
    return out("closed", "close_polite", {}, [{ type: "mark_closed", reason: "abuse" }]);
  if (intent.intent === "ask_refund")
    return out(state, "cannot_promise", {}, [{ type: "escalate_human", reason: "refund_or_discount_request" }]);
  if (intent.intent === "refuse")
    return out("closed", "close_polite", {}, [{ type: "mark_closed", reason: "refused" }]);
  if (intent.intent === "not_ordered")
    // Never confirm RTO on one ambiguous message: a human checks it.
    return out(state, "handoff", {}, [{ type: "escalate_human", reason: "customer_says_not_ordered" }]);

  switch (state) {
    case "start":
    case "awaiting_slot": {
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
      return out("awaiting_slot", "ask_slot", {}, [], { clarifyCount: n });
    }

    case "confirming_slot": {
      const s = ctx.pendingSlot;
      if (intent.intent === "yes" && s && s.window)
        return out("done", "done_slot", { slot: `${s.date} ${s.window}` },
          [{ type: "schedule_reattempt", date: s.date, window: s.window }]);
      if (intent.intent === "give_slot") return step("awaiting_slot", intent, ctx);
      return out("awaiting_slot", "ask_slot", {}, [], { pendingSlot: undefined });
    }

    default:
      return out(state, "close_polite");
  }
}