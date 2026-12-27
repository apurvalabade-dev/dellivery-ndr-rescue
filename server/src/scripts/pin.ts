import "../env.js";
import { TmsClient } from "../tms/client.js";
const c = new TmsClient(process.env.TMS_API_KEY!);
for (const p of ["400013", "110033", "999999"]) {
  try { console.log(p, JSON.stringify(await c.checkPincode(p))); }
  catch (e: any) { console.log(p, "ERR", e.status, String(e.message).slice(0, 120)); }
}
process.exit(0);