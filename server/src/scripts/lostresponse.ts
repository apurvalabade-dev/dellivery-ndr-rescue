import "../env.js";
import { pool, migrate } from "../db/index.js";
import { startConversation } from "../agent/orchestrator.js";
import { reattemptWrite } from "../agent/writes.js";
import { TmsClient, validReattemptDates } from "../tms/client.js";

const awb = process.argv[2];
const key = process.env.TMS_API_KEY!;
await migrate();
const { id } = await startConversation(awb, key);
const ndrId = (await pool.query("SELECT ndr->>'ndr_id' AS n FROM conversations WHERE id=$1", [id])).rows[0].n;

// Drop the response to the first reattempt call, after the real request went through.
const realFetch = globalThis.fetch;
let dropped = false;
globalThis.fetch = (async (url: any, init?: any) => {
  const res = await realFetch(url, init);
  if (!dropped && init?.method === "POST" && String(url).includes("/reattempt")) {
    dropped = true;
    throw new Error("simulated lost response");
  }
  return res;
}) as typeof fetch;

const client = new TmsClient(key);
const date = validReattemptDates().find((d) => d > validReattemptDates()[0]) ?? validReattemptDates()[0];
const r = await reattemptWrite(id, awb, ndrId, client, date, "evening");
globalThis.fetch = realFetch;

const s: any = await client.getShipment(awb);
const n = (s.timeline ?? []).filter((t: any) => t.event === "REATTEMPT_SCHEDULED").length;
console.log("write ok:", r.ok, "| dropped a response:", dropped, "| reattempt entries in TMS:", n);
console.log(n === 1 ? "PASS: exactly one reschedule" : "FAIL");
process.exit(0);