import { pool } from "../db/index.js";
import { TmsClient } from "../tms/client.js";
import { UnknownOutcomeError } from "../tms/http.js";
import type { Window } from "./types.js";
import { createHash } from "node:crypto";

export function prepaidWrite(convId: string, awb: string, ndrId: string, client: TmsClient) {
  const key = `${awb}:${ndrId}:prepaid`;
  return runWrite({
    convId, awb, key, action: "prepaid", payload: {},
    call: () => client.switchPrepaid(awb, key),
    verify: async () => /^PREPAID/i.test(String((await client.getShipment(awb)).payment_mode)),
  });
}

export function rtoWrite(convId: string, awb: string, ndrId: string, client: TmsClient, reason: string) {
  const key = `${awb}:${ndrId}:rto`;
  return runWrite({
    convId, awb, key, action: "rto", payload: { reason },
    call: () => client.confirmRto(awb, reason, key),
    verify: async () => /RTO/i.test(String((await client.getShipment(awb)).status)), // unverified guess at the status name
  });
}

export function addressWrite(
  convId: string, awb: string, ndrId: string, client: TmsClient,
  a: { line1: string; landmark: string; city: string; pincode: string },
) {
  const h = createHash("sha1").update(JSON.stringify(a)).digest("hex").slice(0, 10);
  const key = `${awb}:${ndrId}:address:${h}`;
  return runWrite({
    convId, awb, key, action: "address", payload: { pincode: a.pincode }, // never store address text here
    call: () => client.updateAddress(awb, a, key),
    verify: async () => {
      const s = await client.getShipment(awb);
      return s.address?.pincode === a.pincode && s.address?.line1 === a.line1;
    },
  });
}

// Timeline events. Never put names, phones or addresses in `data`.
export async function ev(convId: string, awb: string, type: string, data: Record<string, unknown> = {}) {
  await pool.query(
    "INSERT INTO events(conversation_id, awb, type, data) VALUES ($1,$2,$3,$4)",
    [convId, awb, type, JSON.stringify(data)],
  );
}

interface WriteOpts {
  convId: string; awb: string; key: string; action: string; payload: unknown;
  call: () => Promise<any>;
  verify: () => Promise<boolean>; // did the write actually land? (read-back)
}

export async function runWrite(o: WriteOpts): Promise<{ ok: boolean }> {
  const ins = await pool.query(
    `INSERT INTO writes(idempotency_key, conversation_id, action, payload)
     VALUES ($1,$2,$3,$4) ON CONFLICT (idempotency_key) DO NOTHING RETURNING 1`,
    [o.key, o.convId, o.action, JSON.stringify(o.payload)],
  );
  if (!ins.rowCount) {
    const { rows } = await pool.query("SELECT status FROM writes WHERE idempotency_key=$1", [o.key]);
    if (rows[0]?.status === "done") return { ok: true }; // already applied, never send twice
  }
  await pool.query("UPDATE writes SET attempts = attempts + 1, updated_at = now() WHERE idempotency_key=$1", [o.key]);

  const mark = (status: string, response: unknown = null) =>
    pool.query("UPDATE writes SET status=$2, response=$3, updated_at=now() WHERE idempotency_key=$1",
      [o.key, status, JSON.stringify(response)]);

  try {
    const resp = await o.call();
    await mark("done", { status: resp?.status ?? null });
    await ev(o.convId, o.awb, "write_ok", { action: o.action });
    return { ok: true };
  } catch (e) {
    if (e instanceof UnknownOutcomeError) {
      try {
        if (await o.verify()) {
          await mark("done", { verified: true });
          await ev(o.convId, o.awb, "write_verified", { action: o.action });
          return { ok: true };
        }
      } catch { /* fall through */ }
      await mark("unknown");
      await ev(o.convId, o.awb, "write_unknown", { action: o.action });
      return { ok: false };
    }
    await mark("failed", { error: (e as any)?.status ?? "error" });
    await ev(o.convId, o.awb, "write_failed", { action: o.action, status: (e as any)?.status ?? null });
    return { ok: false };
  }
}

export function reattemptWrite(
  convId: string, awb: string, ndrId: string, client: TmsClient, date: string, window: Window,
) {
  return runWrite({
    convId, awb, action: "reattempt", payload: { date, window },
    key: `${awb}:${ndrId}:reattempt:${date}:${window}`,
    call: () => client.reattempt(awb, { date, slot: window, note: "Rescheduled by WhatsApp agent" },
      `${awb}:${ndrId}:reattempt:${date}:${window}`),
    verify: async () => {
      const s = await client.getShipment(awb);
      return s.status === "REATTEMPT_SCHEDULED" && s.next_attempt?.date === date && s.next_attempt?.slot === window;
    },
  });
}

export function optOutWrite(convId: string, awb: string, ndrId: string, client: TmsClient) {
  const key = `${awb}:${ndrId}:optout`;
  return runWrite({
    convId, awb, key, action: "opt_out", payload: {},
    call: () => client.optOut(awb, key),
    verify: async () => (await client.getShipment(awb)).opted_out === true,
  });
}