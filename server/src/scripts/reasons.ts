import "dotenv/config";
import { TmsClient } from "../tms/client.js";

const c = new TmsClient(process.env.TMS_API_KEY!);
const counts: Record<string, number> = {};
const other: Record<string, number> = {};
let n = 0;
for await (const e of c.allNdr("open")) {
  n++;
  counts[e.reason_code] = (counts[e.reason_code] ?? 0) + 1;
  const k = `${e.payment_mode}|lang=${e.customer.preferred_language}|landmark=${!!e.address.landmark}`;
  other[k] = (other[k] ?? 0) + 1;
}
console.log(n, "events");
console.log(counts);
console.log(other);