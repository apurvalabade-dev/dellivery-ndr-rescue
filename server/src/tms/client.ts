import { tmsRequest, UnknownOutcomeError } from "./http.js";

export interface NdrEvent {
  ndr_id: string; awb: string; brand: string; reason_code: string;
  courier_remark: string; attempt_no: number; attempted_at: string;
  payment_mode: "COD" | "PREPAID" | string; cod_amount: number;
  customer: { name: string; phone: string; preferred_language: string | null };
  address: { line1: string; landmark?: string; city: string; pincode: string };
  items: { sku: string; name: string; qty: number }[];
}
export interface Page<T> { data: T[]; page: number; per_page: number; total: number; next_page: number | null }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

// Dates the TMS accepts for a re-attempt: today..+3 days (IST), never Sunday.
export function validReattemptDates(today = istToday()): string[] {
  const out: string[] = [];
  for (let i = 0; i <= 3; i++) {
    const d = new Date(today + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + i);
    if (d.getUTCDay() !== 0) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export class TmsClient {
  constructor(private key: string, private base = process.env.TMS_BASE_URL!) {}

  private get<T>(path: string) { return tmsRequest<T>("GET", path, { key: this.key }, this.base); }

  // Same Idempotency-Key on every retry. We still must verify the server dedupes (see test script).
  private async write<T>(path: string, body: unknown, idemKey: string): Promise<T> {
    for (let i = 0; ; i++) {
      try {
        return await tmsRequest<T>("POST", path, { key: this.key, body, headers: { "Idempotency-Key": idemKey } }, this.base);
      } catch (e) {
        if (e instanceof UnknownOutcomeError && i < 4) { await sleep(1000 * 2 ** i); continue; }
        throw e;
      }
    }
  }

  listNdr(status: "open" | "closed", page = 1, perPage = 50) {
    return this.get<Page<NdrEvent>>(`/v1/ndr?status=${status}&page=${page}&per_page=${perPage}`);
  }
  async *allNdr(status: "open" | "closed" = "open") {
    let page: number | null = 1;
    while (page) { const r: Page<NdrEvent> = await this.listNdr(status, page); yield* r.data; page = r.next_page; }
  }
  ndrForAwb(awb: string) { return this.get<Page<NdrEvent>>(`/v1/ndr?awb=${encodeURIComponent(awb)}`); }
  getShipment(awb: string) { return this.get<any>(`/v1/shipments/${encodeURIComponent(awb)}`); }
  checkPincode(pin: string) { return this.get<any>(`/v1/pincodes/${pin}`); }

  reattempt(awb: string, b: { date: string; slot: "morning" | "afternoon" | "evening"; note?: string }, k: string) { return this.write(`/v1/shipments/${awb}/reattempt`, b, k); }
  updateAddress(awb: string, b: { line1: string; landmark: string; city: string; pincode: string }, k: string) { return this.write(`/v1/shipments/${awb}/address`, b, k); }
  switchPrepaid(awb: string, k: string) { return this.write(`/v1/shipments/${awb}/payment-mode`, { mode: "prepaid" }, k); }
  confirmRto(awb: string, reason: string, k: string) { return this.write(`/v1/shipments/${awb}/rto`, { reason }, k); }
  optOut(awb: string, k: string) { return this.write(`/v1/shipments/${awb}/opt-out`, {}, k); }
}