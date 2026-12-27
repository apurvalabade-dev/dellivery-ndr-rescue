import "../env.js";
import { TmsClient } from "../tms/client.js";
const s: any = await new TmsClient(process.env.TMS_API_KEY!).getShipment(process.argv[2]);
console.log(JSON.stringify({ status: s.status, next_attempt: s.next_attempt, payment_mode: s.payment_mode,
  pincode: s.address?.pincode, opted_out: s.opted_out, timeline: s.timeline }, null, 1));
process.exit(0);