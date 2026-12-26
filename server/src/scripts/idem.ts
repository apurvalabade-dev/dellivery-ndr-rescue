import "dotenv/config";
import { TmsClient, validReattemptDates } from "../tms/client.js";

const c = new TmsClient(process.env.TMS_API_KEY!);
const awb = process.argv[2];
const body = { date: validReattemptDates()[1], slot: "morning" as const, note: "idem test" };
const a = await c.reattempt(awb, body, "idem-test-1");
const b = await c.reattempt(awb, body, "idem-test-1");
console.log("first :", JSON.stringify(a));
console.log("second:", JSON.stringify(b));
const s = await c.getShipment(awb);
console.log(JSON.stringify(s.timeline ?? s, null, 1));