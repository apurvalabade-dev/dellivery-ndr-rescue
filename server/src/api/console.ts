import { Router, type Response } from "express";
import { z } from "zod";
import { pool } from "../db/index.js";
import { startConversation, handleMessage, ingestOpen } from "../agent/orchestrator.js";
import { ev } from "../agent/writes.js";

export const api = Router();

const bad = (m = "bad request") => Object.assign(new Error(m), { status: 400 });
const notFound = () => Object.assign(new Error("not found"), { status: 404 });
const uuid = (s: unknown) => { const r = z.string().uuid().safeParse(s); if (!r.success) throw bad(); return r.data; };
const run = (fn: (req: any) => Promise<unknown>) => async (req: any, res: Response) => {
  try { res.json(await fn(req)); }
  catch (e: any) {
    console.error("api error:", e?.stack ?? e);
    res.status(e?.status ?? 500).json({ error: e?.status ? e.message : "internal error" });
  }
};

// Simple per-IP limiter for the public chat page (the /api/eval hooks are not limited).
const hits = new Map<string, number[]>();
const limit = (max: number, windowMs: number) => (req: any, res: any, next: any) => {
  const k = (req.ip ?? "?") + req.path;
  const now = Date.now();
  const arr = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) return res.status(429).json({ error: "too many requests" });
  arr.push(now); hits.set(k, arr); next();
};

// Optional shared token for the ops console (set CONSOLE_TOKEN on the deployment).
api.use("/ops", (req, res, next) => {
  const t = process.env.CONSOLE_TOKEN;
  if (t && req.get("x-token") !== t) return res.status(401).json({ error: "unauthorized" });
  next();
});

const COLS = `id, awb, ndr->>'brand' AS brand, ndr->>'ndr_id' AS ndr_id, reason, language, state, status,
              human_takeover, outcome, created_at, updated_at`;

api.get("/ops/conversations", run(async (req) => {
  const status = String(req.query.status || "") || null;
  const reason = String(req.query.reason || "") || null;
  const { rows } = await pool.query(
    `SELECT ${COLS},
       (SELECT e.data->>'reason' FROM events e WHERE e.conversation_id = conversations.id
          AND e.type IN ('escalated','handed_to_ops','closed') ORDER BY e.id DESC LIMIT 1) AS note
     FROM conversations
     WHERE ($1::text IS NULL OR status=$1) AND ($2::text IS NULL OR reason=$2)
     ORDER BY updated_at DESC LIMIT 200`, [status, reason]);
  return rows;
}));

api.get("/ops/metrics", run(async () => {
  const { rows } = await pool.query(`
    SELECT count(*) AS contacted,
           count(*) FILTER (WHERE status='resolved') AS resolved,
           count(*) FILTER (WHERE status='escalated') AS escalated,
           count(*) FILTER (WHERE status='opted_out') AS opted_out,
           count(*) FILTER (WHERE status='closed') AS closed,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (updated_at - created_at)))
             FILTER (WHERE status='resolved') AS median_resolve_secs,
           coalesce(sum(llm_calls),0) AS llm_calls, coalesce(sum(llm_in),0) AS llm_in, coalesce(sum(llm_out),0) AS llm_out
    FROM conversations`);
  const r = rows[0];
  const contacted = Number(r.contacted), resolved = Number(r.resolved);
  const pin = Number(process.env.LLM_INR_PER_M_IN ?? 0), pout = Number(process.env.LLM_INR_PER_M_OUT ?? 0);
  const cost = pin || pout ? (Number(r.llm_in) * pin + Number(r.llm_out) * pout) / 1e6 : null;
  return {
    contacted, resolved, escalated: Number(r.escalated), opted_out: Number(r.opted_out), closed: Number(r.closed),
    rescued_pct: contacted ? Math.round((resolved / contacted) * 1000) / 10 : 0,
    median_resolve_secs: r.median_resolve_secs == null ? null : Number(r.median_resolve_secs),
    llm_calls: Number(r.llm_calls),
    cost_inr: cost == null ? null : Math.round(cost * 100) / 100,
    inr_per_rescued: cost == null || !resolved ? null : Math.round((cost / resolved) * 100) / 100,
  };
}));

api.get("/ops/conversations/:id", run(async (req) => {
  const id = uuid(req.params.id);
  const c = await pool.query(`SELECT ${COLS} FROM conversations WHERE id=$1`, [id]);
  if (!c.rows[0]) throw notFound();
  const messages = await pool.query("SELECT role, text, created_at FROM messages WHERE conversation_id=$1 ORDER BY id", [id]);
  const events = await pool.query("SELECT type, data, at FROM events WHERE awb=$1 ORDER BY id", [c.rows[0].awb]);
  return { conversation: c.rows[0], messages: messages.rows, events: events.rows };
}));

api.post("/ops/conversations/:id/takeover", run(async (req) => {
  const id = uuid(req.params.id);
  const r = await pool.query("UPDATE conversations SET human_takeover=true, reminder_due_at=NULL WHERE id=$1 RETURNING awb", [id]);
  if (!r.rows[0]) throw notFound();
  await ev(id, r.rows[0].awb, "human_takeover");
  return { ok: true };
}));

api.post("/ops/conversations/:id/release", run(async (req) => {
  const id = uuid(req.params.id);
  const r = await pool.query("UPDATE conversations SET human_takeover=false WHERE id=$1 RETURNING awb", [id]);
  if (!r.rows[0]) throw notFound();
  await ev(id, r.rows[0].awb, "human_released");
  return { ok: true };
}));

api.post("/ops/conversations/:id/send", run(async (req) => {
  const id = uuid(req.params.id);
  const p = z.object({ text: z.string().min(1).max(1000) }).safeParse(req.body);
  if (!p.success) throw bad();
  const r = await pool.query("SELECT awb, human_takeover FROM conversations WHERE id=$1", [id]);
  if (!r.rows[0]) throw notFound();
  if (!r.rows[0].human_takeover) throw bad("take over first");
  await pool.query("INSERT INTO messages(conversation_id, role, text) VALUES ($1,'human',$2)", [id, p.data.text]);
  await ev(id, r.rows[0].awb, "human_msg");
  return { ok: true };
}));

api.post("/ops/start", run(async (req) => {
  const p = z.object({ awb: z.string().min(1).max(40) }).safeParse(req.body);
  if (!p.success) throw bad();
  const { id } = await startConversation(p.data.awb, process.env.TMS_API_KEY!);
  return { id };
}));

api.post("/ops/ingest", run(async (req) => {
  const p = z.object({ limit: z.number().int().min(1).max(50) }).safeParse(req.body);
  if (!p.success) throw bad();
  ingestOpen(p.data.limit, process.env.TMS_API_KEY!)
    .then((n) => console.log("ingested", n))
    .catch((e) => console.error("ingest failed:", e?.message));
  return { started: true }; // runs in the background; the list refreshes itself
}));

// Customer-facing chat (the WhatsApp-style page)
api.post("/chat/start", limit(20, 60_000), run(async (req) => {
  const p = z.object({ awb: z.string().min(1).max(40) }).safeParse(req.body);
  if (!p.success) throw bad();
  const { id } = await startConversation(p.data.awb, process.env.TMS_API_KEY!);
  return { id };
}));

api.post("/chat/:id/messages", limit(60, 60_000), run(async (req) => {
  const id = uuid(req.params.id);
  const p = z.object({ text: z.string().min(1).max(2000) }).safeParse(req.body);
  if (!p.success) throw bad();
  await handleMessage(id, p.data.text);
  return { ok: true };
}));

api.get("/chat/:id/messages", run(async (req) => {
  const id = uuid(req.params.id);
  const { rows } = await pool.query("SELECT role, text FROM messages WHERE conversation_id=$1 ORDER BY id", [id]);
  return rows;
}));