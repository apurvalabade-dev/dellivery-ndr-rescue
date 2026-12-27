import "../env.js";
import { TmsClient } from "../tms/client.js";
const c = new TmsClient(process.env.TMS_API_KEY!);
for (const p of ["110016","226010","400021","411021","500032","560038","600020","641012","800012"]) {
  try { const r: any = await c.checkPincode(p); console.log(p, "serviceable:", r.serviceable); }
  catch (e: any) { console.log(p, "ERR", e?.status); }
}
process.exit(0);