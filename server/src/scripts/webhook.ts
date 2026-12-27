import "../env.js";
import { tmsRequest } from "../tms/http.js";
const url = process.argv[2];
if (!url) { console.error("usage: npx tsx src/scripts/webhook.ts https://<app>/api/webhooks/ndr?token=XXXX"); process.exit(1); }
const r = await tmsRequest("POST", "/v1/webhooks", { key: process.env.TMS_API_KEY!, body: { url } });
console.log(JSON.stringify(r));
process.exit(0);