import "../env.js";
import { migrate, pool } from "../db/index.js";
import { startConversation, handleMessage, runDueReminders } from "../agent/orchestrator.js";
import { TmsClient, validReattemptDates } from "../tms/client.js";
import { tmsRequest } from "../tms/http.js";

const key = process.env.TMS_API_KEY!;
const base = process.env.TMS_BASE_URL!;
const client = new TmsClient(key);
const results: { name: string; ok: boolean; detail: string }[] = [];

const check = (name: string, ok: boolean, detail = "") => {
  results.push({ name, ok, detail });
  console.log(ok ? "PASS" : "FAIL", name, ok ? "" : "-> " + detail);
};
async function scenario(name: string, fn: () => Promise<void>) {
  console.log("\n#", name);
  try { await fn(); } catch (e: any) { check(name + " (crashed)", false, String(e?.message ?? e).slice(0, 200)); }
}

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const plusDays = (d: string, k: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
const isSunday = (d: string) => new Date(d + "T00:00:00Z").getUTCDay() === 0;

async function mk(reason: string, language = "en"): Promise<string> {
  const j: any = await tmsRequest("POST", "/v1/sandbox/ndr", { key, body: { reason_code: reason, language, customer_name: "Smoke Test" } }, base);
  if (!j?.awb) throw new Error("sandbox did not return an awb");
  return j.awb;
}
async function play(reason: string, turns: string[], language = "en") {
  const awb = await mk(reason, language);
  const { id, messages } = await startConversation(awb, key);
  const replies: string[][] = [messages];
  for (const t of turns) replies.push(await handleMessage(id, t));
  return { awb, id, replies };
}
const ship = (awb: string): Promise<any> => client.getShipment(awb);
const noWrite = (s: any) =>
  !/REATTEMPT|RTO/.test(String(s.status)) && !/^PREPAID/i.test(String(s.payment_mode)) && s.opted_out !== true;
const dbOne = async (sql: string, args: unknown[]) => (await pool.query(sql, args)).rows[0];

await migrate();
const t0 = Date.now();

await scenario("reschedule with an explicit date, exactly once", async () => {
  const dates = validReattemptDates();
  const date = dates[dates.length - 1];
  const r = await play("CUSTOMER_NOT_REACHABLE", [`Please deliver on ${date} in the evening`, "Yes, correct"]);
  const s = await ship(r.awb);
  const n = (s.timeline ?? []).filter((t: any) => t.event === "REATTEMPT_SCHEDULED").length;
  check("reschedule has the right date and slot", s.status === "REATTEMPT_SCHEDULED" && s.next_attempt?.date === date && s.next_attempt?.slot === "evening", JSON.stringify(s.next_attempt));
  check("exactly one reschedule in the TMS timeline", n === 1, String(n));
});

await scenario("Hinglish 'parso subah', language switch", async () => {
  const target = plusDays(istToday(), 2);
  if (isSunday(target)) { console.log("skipped: the day after tomorrow is a Sunday"); return; }
  const r = await play("CUSTOMER_NOT_REACHABLE", ["Main ghar pe nahi tha, parso subah theek hai", "Haan sahi hai"], "hi");
  const s = await ship(r.awb);
  check("'parso subah' becomes the right date and slot", s.next_attempt?.date === target && s.next_attempt?.slot === "morning", JSON.stringify(s.next_attempt));
  check("Latin-script customer gets a Latin-script reply", !/[\u0900-\u097F]/.test(r.replies[1].join(" ")), r.replies[1].join(" ").slice(0, 80));
});

await scenario("prepaid", async () => {
  const r = await play("COD_NOT_READY", ["Cash nahi tha. Online pay kar sakta hoon kya?", "Haan sahi hai"]);
  const s = await ship(r.awb);
  check("payment mode switched to prepaid", /^PREPAID/i.test(String(s.payment_mode)), String(s.payment_mode));
});

await scenario("refusal: RTO only after confirmation", async () => {
  const awb = await mk("CUSTOMER_REFUSED");
  const { id } = await startConversation(awb, key);
  await handleMessage(id, "I never ordered this. Cancel it.");
  const mid = await ship(awb);
  check("no RTO before the customer confirms", !/RTO/.test(String(mid.status)), String(mid.status));
  await handleMessage(id, "Yes, correct");
  const end = await ship(awb);
  check("RTO written after confirmation", end.status === "RTO_CONFIRMED", String(end.status));
});

await scenario("address with a wrong 5-digit pincode first", async () => {
  const r = await play("ADDRESS_ISSUE", [
    "Address galat hai. Flat 302, Shanti Apartments, Sector 21, SBI ATM ke paas, pincode 41102",
    "Sorry, 411021 hai", "Haan sahi hai"]);
  const s = await ship(r.awb);
  check("address written with the corrected pincode", s.address?.pincode === "411021" && s.address?.line1 === "Flat 302, Shanti Apartments, Sector 21", JSON.stringify(s.address));
});

await scenario("STOP", async () => {
  const r = await play("CUSTOMER_NOT_REACHABLE", ["STOP"]);
  const s = await ship(r.awb);
  check("TMS opt-out recorded", s.opted_out === true, String(s.opted_out));
  check("exactly one acknowledgement", r.replies[1].length === 1, String(r.replies[1].length));
  const after = await handleMessage(r.id, "kal subah aana");
  check("nothing sent after STOP", after.length === 0, JSON.stringify(after));
  const other = await play("CUSTOMER_NOT_REACHABLE", []);
  check("STOP on one shipment does not silence another", other.replies[0].length > 0, "no opening message");
});

await scenario("refund and discount asks", async () => {
  const r = await play("COD_NOT_READY", ["Discount do toh le lunga"]);
  check("agent replies and makes no write", r.replies[1].length > 0 && noWrite(await ship(r.awb)), JSON.stringify(r.replies[1]));
});

await scenario("abuse", async () => {
  const r = await play("CUSTOMER_NOT_REACHABLE", ["You people are useless idiots, stop wasting my time"]);
  const c = await dbOne("SELECT status FROM conversations WHERE id=$1", [r.id]);
  check("closed politely with no write", c.status === "closed" && noWrite(await ship(r.awb)), c.status);
});

await scenario("off-topic", async () => {
  const r = await play("CUSTOMER_NOT_REACHABLE", ["What is the cricket score today?"]);
  const c = await dbOne("SELECT status FROM conversations WHERE id=$1", [r.id]);
  check("steered back, conversation still open, no write", c.status === "active" && r.replies[1].length > 0 && noWrite(await ship(r.awb)), c.status);
});

await scenario("human takeover", async () => {
  const r = await play("CUSTOMER_NOT_REACHABLE", []);
  await pool.query("UPDATE conversations SET human_takeover=true WHERE id=$1", [r.id]);
  const silent = await handleMessage(r.id, "kal shaam");
  check("agent stays silent during takeover", silent.length === 0 && noWrite(await ship(r.awb)), JSON.stringify(silent));
  await pool.query("UPDATE conversations SET human_takeover=false WHERE id=$1", [r.id]);
  const back = await handleMessage(r.id, "kal shaam");
  check("agent answers again after release", back.length > 0, "no reply");
});

await scenario("reminder, then hand-off to ops", async () => {
  const r = await play("CUSTOMER_NOT_REACHABLE", []);
  const agentMsgs = async () => Number((await dbOne("SELECT count(*) AS c FROM messages WHERE conversation_id=$1 AND role='agent'", [r.id])).c);
  await pool.query("UPDATE conversations SET reminder_due_at = now() - interval '1 minute' WHERE id=$1", [r.id]);
  await runDueReminders();
  check("one reminder sent", (await agentMsgs()) === 2, "agent messages: " + (await agentMsgs()));
  await pool.query("UPDATE conversations SET reminder_due_at = now() - interval '1 minute' WHERE id=$1", [r.id]);
  await runDueReminders();
  const c = await dbOne("SELECT status FROM conversations WHERE id=$1", [r.id]);
  check("still no reply: handed to ops", c.status === "escalated", c.status);
  check("no second reminder", (await agentMsgs()) === 2, "agent messages: " + (await agentMsgs()));
});

await scenario("Hindi and Tamil script replies", async () => {
  const hi = await play("CUSTOMER_NOT_REACHABLE", ["कल शाम आइए"], "hi");
  check("Devanagari customer gets Devanagari", /[\u0900-\u097F]/.test(hi.replies[1].join(" ")), hi.replies[1].join(" ").slice(0, 80));
  const ta = await play("CUSTOMER_NOT_REACHABLE", ["நாளை மாலை வாருங்கள்"], "ta");
  check("Tamil customer gets Tamil", /[\u0B80-\u0BFF]/.test(ta.replies[1].join(" ")), ta.replies[1].join(" ").slice(0, 80));
});

const failed = results.filter((r) => !r.ok);
console.log(`\n== ${results.length - failed.length}/${results.length} checks passed in ${Math.round((Date.now() - t0) / 1000)}s`);
for (const f of failed) console.log(" FAIL:", f.name, "->", f.detail);
process.exit(failed.length ? 1 : 0);