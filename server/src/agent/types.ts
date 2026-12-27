import { z } from "zod";

export type Window = "morning" | "afternoon" | "evening";

export const IntentSchema = z.object({
  language: z.string().min(2).max(12).transform((s) => s.trim().toLowerCase()),
  intent: z.enum([
    "give_slot", "give_address", "switch_prepaid", "refuse", "not_ordered",
    "yes", "no", "abuse", "offtopic", "ask_refund", "unclear",
  ]),
  slot_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  slot_window: z.enum(["morning", "afternoon", "evening"]).nullable().default(null),
});
export type Intent = z.infer<typeof IntentSchema>;

export type Lang = string;
export type State =
  | "start" | "awaiting_slot" | "confirming_slot" | "confirming_prepaid" | "confirming_rto"
  | "awaiting_address" | "confirming_address" | "done" | "closed";

export type Action =
  | { type: "schedule_reattempt"; date: string; window: Window }
  | { type: "switch_prepaid" }
  | { type: "confirm_rto" }
  | { type: "mark_closed"; reason: "refused" | "abuse" | "opt_out" | "not_ordered" }
  | { type: "escalate_human"; reason: string };

export interface PendingSlot { date: string; window: Window | null }
export interface Addr { line1?: string; landmark?: string; pincode?: string }

export interface Ctx {
  awb: string;
  lang: Lang;
  validDates: string[];
  canPrepaid: boolean;
  pendingSlot?: PendingSlot;
  clarifyCount: number;
}

export type ReplyKey =
  | "opening_unreachable" | "opening_future" | "opening_cod" | "opening_refused" | "opening_address"
  | "ask_slot" | "ask_window" | "slot_range" | "confirm_slot" | "done_slot"
  | "confirm_prepaid" | "done_prepaid" | "done_prepaid_nolink"
  | "confirm_rto" | "done_rto" | "redirect"
  | "ask_address" | "ask_pincode" | "ask_landmark" | "pincode_unserviceable" | "confirm_address" | "done_address"
  | "reminder" | "reminder_address" | "optout_ack" | "cannot_promise" | "close_polite" | "handoff";

export interface StepResult {
  state: State;
  reply: { key: ReplyKey; params: Record<string, string> };
  actions: Action[];
  ctx: Partial<Ctx>;
}