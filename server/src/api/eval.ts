import { Router } from "express";
import { z } from "zod";
import { startConversation, handleMessage } from "../agent/orchestrator.js";

export const evalRouter = Router();

const fail = (res: any, e: any) => {
  console.error("eval error:", e?.stack ?? e);
  res.status(e?.status ?? 500).json({ error: e?.status ? e.message : "internal error" });
};
evalRouter.post("/conversations", async (req, res) => {
  const p = z.object({ awb: z.string().min(1), tms_api_key: z.string().min(1) }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "awb and tms_api_key required" });
  try {
    const { id, messages } = await startConversation(p.data.awb, p.data.tms_api_key);
    res.json({ conversation_id: id, messages: messages.map((text) => ({ text })) });
  } catch (e) { fail(res, e); }
});

evalRouter.post("/conversations/:id/messages", async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const p = z.object({ text: z.string().min(1).max(2000) }).safeParse(req.body);
  if (!id.success || !p.success) return res.status(400).json({ error: "bad request" });
  try {
    const messages = await handleMessage(id.data, p.data.text);
    res.json({ messages: messages.map((text) => ({ text })) });
  } catch (e) { fail(res, e); }
});