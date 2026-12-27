import { createHmac } from "node:crypto";
import { pool } from "../db/index.js";

import { TmsError } from "../tms/http.js";
import { anthropicLLM, usageStore, type LLM } from "./llm.js";
import { brandConfig } from "./brands.js";
import { detectWindow } from "./window.js";
import { step } from "./machine.js";
import { renderAny } from "./translate.js";
import { isOptOut, detectScript } from "../safety/lang.js";
import { ev, reattemptWrite, optOutWrite, prepaidWrite, rtoWrite, addressWrite } from "./writes.js";
import { absorb, missing, looksLikeAddress } from "./address.js";
import type { Addr, Ctx, Intent, ReplyKey, StepResult } from "./types.js";

import { TmsClient, validReattemptDates, type NdrEvent, type Page } from "../tms/client.js";
import { classify, todayIST } from "./classify.js";
import { isYes } from "./yes.js";

const REMINDER_MIN = Number(process.env.REMINDER_MINUTES ?? 30);
const dueAt = () => new Date(Date.now() + REMINDER_MIN * 60_000);
let llm: LLM = anthropicLLM;
export const setLLM = (f: LLM) => { llm = f; };

const httpError = (status: number, message: string) => Object.assign(new Error(message), { status });
const phoneHash = (p: string) => createHmac("sha256", process.env.PHONE_SALT ?? "dev").update(p).digest("hex");
const keyHash = (k: string) => createHmac("sha256", process.env.PHONE_SALT ?? "dev").update(k).digest("hex").slice(0, 16);

const tails = new Map<string, Promise<unknown>>();
function withLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const run = (tails.get(id) ?? Promise.resolve()).catch(() => {}).then(fn);
  tails.set(id, run.catch(() => {}));
  return run;
}

const SIGNOFF: Record<string, string> = { en: "Have a great day!", hinglish: "Aapka din shubh ho!", hi: "आपका दिन शुभ हो!", ta: "இனிய நாளாக அமையட்டும்!" };
const SIGNOFF_KEYS = new Set<ReplyKey>(["done_slot", "done_prepaid", "done_prepaid_nolink", "done_address"]);

async function say(convId: string, awb: string, key: ReplyKey, lang: string, params: Record<string, string> = {}) {
  const brand = (await pool.query("SELECT ndr->>'brand' AS brand FROM conversations WHERE id=$1", [convId])).rows[0]?.brand as string | undefined;
  const cfg = brandConfig(brand);
  const useLang = cfg.languages === "any" || cfg.languages.includes(lang) ? lang : cfg.languages[0];
  const r = await renderAny(key, useLang, params, llm);
  const text = cfg.tone === "friendly" && SIGNOFF_KEYS.has(key) && SIGNOFF[useLang] ? `${r.text} ${SIGNOFF[useLang]}` : r.text;
  await pool.query("INSERT INTO messages(conversation_id, role, text) VALUES ($1,'agent',$2)", [convId, text]);
  await ev(convId, awb, r.ok ? "msg_out" : "msg_out_translation_fallback", { key, lang: useLang });
  return text;
}

const OPENINGS: Record<string, { key: ReplyKey; state: string; prepaid: boolean }> = {
  CUSTOMER_NOT_REACHABLE: { key: "opening_unreachable", state: "start", prepaid: false },
  FUTURE_DELIVERY_REQUESTED: { key: "opening_future", state: "start", prepaid: false },
  COD_NOT_READY: { key: "opening_cod", state: "start", prepaid: true },
  CUSTOMER_REFUSED: { key: "opening_refused", state: "start", prepaid: false },
  ADDRESS_ISSUE: { key: "opening_address", state: "awaiting_address", prepaid: false },
};

export async function startConversation(awb: string, tmsKey: string) {
  // Try the primary TMS host, then the alternate; remember which one accepted this key.
  const bases = [process.env.TMS_BASE_URL, process.env.TMS_BASE_URL_ALT].filter(Boolean) as string[];
  let client: TmsClient | undefined;
  let page: Page<NdrEvent> | undefined;
  let base = "";
  let lastErr: unknown;
  for (const b of bases) {
    try { const c = new TmsClient(tmsKey, b); page = await c.ndrForAwb(awb); client = c; base = b; break; }
    catch (e) { lastErr = e; }
  }
  if (!client || !page) throw lastErr ?? httpError(502, "TMS unreachable");
  const ndr = page.data[0];
  if (!ndr) throw httpError(404, "No NDR found for this AWB");

  const pHash = phoneHash(ndr.customer.phone);
  const lang = ndr.customer.preferred_language || "en";
  const open = OPENINGS[ndr.reason_code];
  const cfg = brandConfig(ndr.brand);

  // Opt-out is per shipment (the TMS keeps the flag), because sandbox customers share one phone number.
  let optedOut = false;
  try { optedOut = (await client.getShipment(awb)).opted_out === true; } catch { /* treat as not opted out */ }
  if (!optedOut)
    optedOut = (await pool.query(
      "SELECT 1 FROM conversations WHERE awb=$1 AND tms_key_hash=$2 AND status='opted_out' LIMIT 1",
      [awb, keyHash(tmsKey)])).rowCount! > 0;

  const { rows } = await pool.query(
    `INSERT INTO conversations(awb, tms_key, tms_key_hash, phone_hash, reason, language, ndr, status, state, ctx, reminder_due_at, tms_base)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [awb, tmsKey, keyHash(tmsKey), pHash, ndr.reason_code, lang, JSON.stringify(ndr),
     optedOut ? "opted_out" : open ? "active" : "escalated", open?.state ?? "start",
     JSON.stringify({ clarifyCount: 0, canPrepaid: !!open?.prepaid && ndr.payment_mode === "COD" && cfg.allowedActions.prepaid, addr: {} }),
     optedOut || !open ? null : dueAt(), base],
  );
  const id: string = rows[0].id;
  await ev(id, awb, "ndr_received", { ndr_id: ndr.ndr_id, reason: ndr.reason_code, attempt: ndr.attempt_no });

  if (optedOut) { await ev(id, awb, "skipped_opted_out"); return { id, messages: [] as string[] }; }
  if (!open) {
    await ev(id, awb, "escalated", { reason: "unknown_reason:" + ndr.reason_code });
    return { id, messages: [await say(id, awb, "handoff", lang)] };
  }
  return { id, messages: [await say(id, awb, open.key, lang, { awb })] };
}

// Runs actions, writes to the TMS, persists state, sends the reply.
async function applyResult(
  id: string, conv: any, r: StepResult, client: TmsClient, ndrId: string, saved: any, base: Ctx,
): Promise<string[]> {
  const awb: string = conv.awb;
  const cfg = brandConfig(conv.ndr?.brand);
const blockedAction = r.actions.find((a) =>
  (a.type === "schedule_reattempt" && !cfg.allowedActions.reattempt) ||
  (a.type === "switch_prepaid" && !cfg.allowedActions.prepaid) ||
  (a.type === "confirm_rto" && !cfg.allowedActions.rto));
if (blockedAction) {
  await ev(id, awb, "action_blocked_by_brand_config", { action: blockedAction.type });
  await pool.query("UPDATE conversations SET status='escalated', reminder_due_at=NULL, updated_at=now() WHERE id=$1", [id]);
  return [await say(id, awb, "handoff", r.ctx.lang ?? base.lang)];
}
  const newLang = r.ctx.lang ?? base.lang;
  let status = "active";
  let outcome: unknown = null;
  let writeFailed = false;
  let key = r.reply.key;
  const params = { ...r.reply.params };

  for (const a of r.actions) {
    if (a.type === "schedule_reattempt") {
      const w = await reattemptWrite(id, awb, ndrId, client, a.date, a.window);
      if (!w.ok) writeFailed = true; else outcome = { type: "reattempt", date: a.date, window: a.window };
    } else if (a.type === "switch_prepaid") {
      const w = await prepaidWrite(id, awb, ndrId, client);
      if (!w.ok) writeFailed = true;
      else {
        outcome = { type: "prepaid" };
        try { const s = await client.getShipment(awb); if (s.payment_link) params.link = String(s.payment_link); } catch { /* optional */ }
        if (!params.link) key = "done_prepaid_nolink";
      }
    } else if (a.type === "confirm_rto") {
      const w = await rtoWrite(id, awb, ndrId, client, "customer_refused");
      if (!w.ok) writeFailed = true; else outcome = { type: "rto" };
    } else if (a.type === "mark_closed") {
      status = "closed";
      await ev(id, awb, "closed", { reason: a.reason });
    } else if (a.type === "escalate_human") {
      await ev(id, awb, "escalated", { reason: a.reason });
      if (a.reason !== "refund_or_discount_request") status = "escalated";
    }
  }

  if (writeFailed) {
    await pool.query("UPDATE conversations SET status='escalated', reminder_due_at=NULL, updated_at=now() WHERE id=$1", [id]);
    return [await say(id, awb, "handoff", newLang)];
  }
  if (r.state === "done") status = "resolved";

  const newCtx = {
    ...saved,
    clarifyCount: r.ctx.clarifyCount ?? base.clarifyCount,
    pendingSlot: "pendingSlot" in r.ctx ? r.ctx.pendingSlot : base.pendingSlot,
  };
  await pool.query(
    `UPDATE conversations SET state=$2, status=$3, language=$4, ctx=$5, outcome=$6,
     reminder_due_at=$7, updated_at=now() WHERE id=$1`,
    [id, r.state, status, newLang, JSON.stringify(newCtx), outcome ? JSON.stringify(outcome) : null,
     status === "active" ? dueAt() : null],
  );
  return [await say(id, awb, key, newLang, params)];
}

const isServiceable = (r: any): boolean | null => {
  const v = r?.serviceable ?? r?.is_serviceable ?? r?.data?.serviceable;
  return typeof v === "boolean" ? v : null; // null = response shape unknown
};

async function handleAddress(id: string, conv: any, text: string, client: TmsClient, ndrId: string): Promise<string[]> {
  const awb: string = conv.awb;
  const saved = conv.ctx ?? {};
  let lang: string = conv.language ?? "en";
  let addr: Addr = saved.addr ?? {};
  let tries: number = saved.addrTries ?? 0;

  const script = detectScript(text);
  if (script === "devanagari") lang = "hi"; else if (script === "tamil") lang = "ta";

  const save = (state: string, status: string, outcome: unknown = null) =>
    pool.query(
      `UPDATE conversations SET state=$2, status=$3, language=$4, ctx=$5, outcome=$6, reminder_due_at=$7, updated_at=now() WHERE id=$1`,
      [id, state, status, lang, JSON.stringify({ ...saved, addr, addrTries: tries }),
       outcome ? JSON.stringify(outcome) : null, status === "active" ? dueAt() : null]);
  const reply = async (state: string, status: string, key: ReplyKey, params: Record<string, string> = {}, outcome: unknown = null) => {
    await save(state, status, outcome);
    return [await say(id, awb, key, lang, params)];
  };
  const handoff = async () => { await ev(id, awb, "escalated", { reason: "address_flow_stuck" }); return reply(conv.state, "escalated", "handoff"); };

  if (conv.state === "confirming_address") {
    if (isYes(text)) {
      const a = { line1: addr.line1!, landmark: addr.landmark!, city: conv.ndr.address.city as string, pincode: addr.pincode! };
      if (!brandConfig(conv.ndr?.brand).allowedActions.address) return handoff();
      const w = await addressWrite(id, awb, ndrId, client, a);
      if (!w.ok) return handoff();
      return reply("done", "resolved", "done_address", {}, { type: "address", pincode: a.pincode });
    }
    addr = {};
    return reply("awaiting_address", "active", "ask_address");
  }

  // awaiting_address
 if (!looksLikeAddress(text)) {
  const intent = await classify(text, llm, todayIST());
  if (intent.language && intent.language !== "unknown") lang = intent.language;
  if (["abuse", "refuse", "ask_refund", "not_ordered", "offtopic"].includes(intent.intent)) {
    const ctx: Ctx = { awb, lang, validDates: [], canPrepaid: false, clarifyCount: tries };
    return applyResult(id, conv, step(conv.state, intent, ctx), client, ndrId, saved, ctx);
  }
  tries++;
  if (tries >= 3) return handoff();
  return reply("awaiting_address", "active", "ask_address");
}

  const before = JSON.stringify(addr);
  addr = absorb(addr, text, missing(addr));
  if (JSON.stringify(addr) === before) tries++;
  if (tries >= 3) return handoff();

  const miss = missing(addr);
  if (miss) return reply("awaiting_address", "active", miss === "line1" ? "ask_address" : miss === "pincode" ? "ask_pincode" : "ask_landmark");

  let ok: boolean | null = null;
  try { ok = isServiceable(await client.checkPincode(addr.pincode!)); }
  catch (e) { ok = e instanceof TmsError && e.status === 404 ? false : null; }
  await ev(id, awb, "pincode_checked", { result: ok === null ? "unknown" : ok });
  if (ok === false) {
    addr.pincode = undefined; tries++;
    if (tries >= 3) return handoff();
    return reply("awaiting_address", "active", "pincode_unserviceable");
  }
  const summary = [addr.line1, addr.landmark, conv.ndr.address.city, addr.pincode].join(", ");
  return reply("confirming_address", "active", "confirm_address", { address: summary });
}

export function handleMessage(id: string, text: string): Promise<string[]> {
  return withLock(id, async () => {
    const used = { calls: 0, inTok: 0, outTok: 0 };
    try { return await usageStore.run(used, () => processMessage(id, text)); }
    finally {
      if (used.calls)
        await pool.query(
          "UPDATE conversations SET llm_calls=llm_calls+$2, llm_in=llm_in+$3, llm_out=llm_out+$4 WHERE id=$1",
          [id, used.calls, used.inTok, used.outTok]).catch(() => {});
    }
  });
}

async function processMessage(id: string, text: string): Promise<string[]> {
  const { rows } = await pool.query("SELECT * FROM conversations WHERE id=$1", [id]);
  const conv = rows[0];
  if (!conv) throw httpError(404, "Unknown conversation");
  const awb: string = conv.awb;

  await pool.query("INSERT INTO messages(conversation_id, role, text) VALUES ($1,'customer',$2)", [id, text]);
  await ev(id, awb, "msg_in", { chars: text.length });
  if (conv.human_takeover || conv.status !== "active") return [];

  const saved = conv.ctx ?? {};
  const lang: string = conv.language ?? "en";
  const client = new TmsClient(conv.tms_key, conv.tms_base ?? undefined);
  const ndrId: string = conv.ndr.ndr_id;

  if (isOptOut(text)) {
    await optOutWrite(id, awb, ndrId, client);
    await pool.query("UPDATE conversations SET status='opted_out', reminder_due_at=NULL, updated_at=now() WHERE id=$1", [id]);
    await ev(id, awb, "opted_out");
    return [await say(id, awb, "optout_ack", lang)];
  }

  if (conv.state === "awaiting_address" || conv.state === "confirming_address")
    return handleAddress(id, conv, text, client, ndrId);

  const confirming = conv.state === "confirming_slot" || conv.state === "confirming_prepaid" || conv.state === "confirming_rto";
  let intent: Intent = confirming && isYes(text)
    ? { language: lang, intent: "yes", slot_date: null, slot_window: null }
    : await classify(text, llm, todayIST());

  // A time-of-day word is detected in code, so a typo or an odd label does not lose the answer.
  const win = detectWindow(text);
  if (win && !intent.slot_window) intent = { ...intent, slot_window: win };
  if ((conv.state === "awaiting_slot" || conv.state === "start") && saved.pendingSlot?.date &&
      intent.slot_window && ["unclear", "no", "offtopic", "yes"].includes(intent.intent))
    intent = { ...intent, intent: "give_slot" };

  const ctx: Ctx = {
    awb, lang, validDates: validReattemptDates(), canPrepaid: !!saved.canPrepaid,
    pendingSlot: saved.pendingSlot, clarifyCount: saved.clarifyCount ?? 0,
  };
  return applyResult(id, conv, step(conv.state, intent, ctx), client, ndrId, saved, ctx);
}
// One reminder if the customer has not replied.
function sendReminder(id: string) {
  return withLock(id, async () => {
    const { rows } = await pool.query(
      `UPDATE conversations SET reminder_sent=true, reminder_due_at = now() + make_interval(mins => $2)
       WHERE id=$1 AND status='active' AND human_takeover=false AND reminder_sent=false
       RETURNING awb, language, state`, [id, Math.max(1, Math.round(REMINDER_MIN))]);
    const c = rows[0];
    if (!c) return;
    await say(id, c.awb, String(c.state).includes("address") ? "reminder_address" : "reminder", c.language ?? "en", { awb: c.awb });
    await ev(id, c.awb, "reminder_sent");
  });
}

export async function runDueReminders() {
  const due = await pool.query(
    `SELECT id FROM conversations WHERE status='active' AND human_takeover=false AND reminder_sent=false
     AND reminder_due_at IS NOT NULL AND reminder_due_at <= now() LIMIT 20`);
  for (const r of due.rows) await sendReminder(r.id).catch((e) => console.error("reminder failed:", e?.message));

  // Still no reply after the reminder: hand to the ops team.
  const stale = await pool.query(
    `UPDATE conversations SET status='escalated', reminder_due_at=NULL, updated_at=now()
     WHERE status='active' AND human_takeover=false AND reminder_sent=true
     AND reminder_due_at IS NOT NULL AND reminder_due_at <= now() RETURNING id, awb`);
  for (const r of stale.rows) await ev(r.id, r.awb, "handed_to_ops", { reason: "no_reply_after_reminder" });
}
export async function ingestOpen(limit: number, tmsKey: string) {
  const client = new TmsClient(tmsKey);
  let started = 0;
  for await (const e of client.allNdr("open")) {
    const seen = await pool.query("SELECT 1 FROM conversations WHERE awb=$1 LIMIT 1", [e.awb]);
    if (seen.rowCount) continue;
    try { await startConversation(e.awb, tmsKey); started++; }
    catch (err: any) { console.error("ingest:", err?.message); }
    if (started >= limit) break;
  }
  return started;
}


export async function startIfNew(awb: string, tmsKey: string) {
  const seen = await pool.query("SELECT 1 FROM conversations WHERE awb=$1 AND tms_key_hash=$2 LIMIT 1", [awb, keyHash(tmsKey)]);
  if (seen.rowCount) return null;
  return startConversation(awb, tmsKey);
}