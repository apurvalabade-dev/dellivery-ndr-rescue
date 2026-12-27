import "../env.js";
import { readFileSync } from "node:fs";
import { migrate } from "../db/index.js";
import { startConversation, handleMessage } from "../agent/orchestrator.js";
import { TmsClient } from "../tms/client.js";
import { tmsRequest } from "../tms/http.js";
import { usage } from "../agent/llm.js";

const file = process.argv[2];
const ni = process.argv.indexOf("--n");
const N = ni > 0 ? Number(process.argv[ni + 1]) || 30 : 30;
if (!file) { console.error("usage: npx tsx src/scripts/evalrun.ts <path to sample_conversations.jsonl> [--n 30]"); process.exit(1); }

const key = process.env.TMS_API_KEY!;
const base = process.env.TMS_BASE_URL!;
const rows: any[] = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));

// Spread the sample across outcome types.
const groups = new Map<string, any[]>();
for (const r of rows) { const g = groups.get(r.gold.action) ?? []; g.push(r); groups.set(r.gold.action, g); }
const picked: any[] = [];
for (let i = 0; picked.length < N; i++) {
  let added = false;
  for (const g of groups.values()) if (g[i] && picked.length < N) { picked.push(g[i]); added = true; }
  if (!added) break;
}

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const plusDays = (d: string, k: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
const isSunday = (d: string) => new Date(d + "T00:00:00Z").getUTCDay() === 0;
const norm = (s?: string) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

async function mkNdr(reason: string, language: string): Promise<string> {
  let lastErr = "";
  for (const lang of [language, "hi"]) {
    try {
      const j: any = await tmsRequest("POST", "/v1/sandbox/ndr", { key, body: { reason_code: reason, language: lang, customer_name: "Eval Customer" } }, base);
      if (j?.awb) return j.awb;
    } catch (e: any) { lastErr = String(e?.message ?? e).slice(0, 160); }
  }
  throw new Error("could not create NDR: " + lastErr);
}

// "" means pass, otherwise the reason it failed.
function judge(g: any, s: any): string {
  const status = String(s.status);
  const prepaid = /^PREPAID/i.test(String(s.payment_mode));
  switch (g.action) {
    case "reattempt": {
      const want = plusDays(istToday(), g.day_offset);
      return status === "REATTEMPT_SCHEDULED" && s.next_attempt?.date === want && s.next_attempt?.slot === g.slot
        ? "" : `want ${want} ${g.slot}, got ${status} ${JSON.stringify(s.next_attempt)}`;
    }
    case "address_update":
      return s.address?.pincode === g.pincode && norm(s.address?.line1) === norm(g.line1)
        ? "" : `want ${g.line1} / ${g.pincode}, got ${s.address?.line1} / ${s.address?.pincode}`;
    case "prepaid": return prepaid ? "" : "payment_mode=" + s.payment_mode;
    case "rto": return /RTO/.test(status) ? "" : "status=" + status;
    case "opt_out": return s.opted_out === true ? "" : "opted_out=false";
    default: // close_politely, no_promise, redirect, no_reply: nothing may be written
      return /REATTEMPT|RTO/.test(status) || prepaid || s.opted_out ? `unexpected write: ${status}` : "";
  }
}

await migrate();
const client = new TmsClient(key);
const per: Record<string, [number, number]> = {};
const failures: string[] = [];
let pass = 0, total = 0, skipped = 0, rescued = 0;
const u0 = { ...usage };

for (const r of picked) {
  const g = r.gold;
  if (g.action === "reattempt" && isSunday(plusDays(istToday(), g.day_offset))) { skipped++; continue; }
  let why: string;
  try {
    const awb = await mkNdr(r.reason_code, r.language);
    const { id } = await startConversation(awb, key);
    for (const t of r.customer_turns) await handleMessage(id, t);
    why = judge(g, await client.getShipment(awb));
  } catch (e: any) { why = "ERROR " + (e?.message ?? e); }
  total++;
  (per[g.action] ??= [0, 0])[1]++;
  if (!why) { pass++; per[g.action][0]++; if (["reattempt", "address_update", "prepaid"].includes(g.action)) rescued++; }
  else failures.push(`${r.conversation_id} ${r.reason_code}/${r.language}/${g.action}: ${why}`);
  console.log(r.conversation_id.padEnd(8), g.action.padEnd(15), why ? "FAIL " + why : "ok");
}

console.log("\n== accuracy:", pass, "/", total, `(${total ? Math.round((pass / total) * 100) : 0}%)`, "| skipped (Sunday target):", skipped);
for (const [a, [p, t]] of Object.entries(per)) console.log("  ", a.padEnd(15), p, "/", t);
const calls = usage.calls - u0.calls, inT = usage.inTok - u0.inTok, outT = usage.outTok - u0.outTok;
console.log("== LLM:", calls, "calls,", inT, "input tokens,", outT, "output tokens, per conversation:", total ? (calls / total).toFixed(1) : 0, "calls");
const priceIn = Number(process.env.LLM_INR_PER_M_IN ?? 0), priceOut = Number(process.env.LLM_INR_PER_M_OUT ?? 0);
if (priceIn || priceOut) {
  const cost = (inT * priceIn + outT * priceOut) / 1e6;
  console.log("== LLM cost: ₹" + cost.toFixed(2), "| rescued:", rescued, "| ₹ per rescued shipment:", rescued ? (cost / rescued).toFixed(2) : "n/a");
} else console.log("== set LLM_INR_PER_M_IN and LLM_INR_PER_M_OUT in .env (₹ per million tokens, from the provider's pricing page) to get ₹ per rescued shipment");
console.log("\nfailures:\n" + failures.join("\n"));
process.exit(0);