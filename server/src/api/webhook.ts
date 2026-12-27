import { Router } from "express";
import { startIfNew } from "../agent/orchestrator.js";

export const webhookRouter = Router();

webhookRouter.post("/ndr", (req, res) => {
  const token = process.env.WEBHOOK_TOKEN;
  if (token && req.query.token !== token) return res.status(401).json({ error: "unauthorized" });
  const b: any = req.body ?? {};
  const awb = String(b?.data?.awb ?? b?.awb ?? b?.ndr?.awb ?? b?.data?.ndr?.awb ?? "");
  if (!awb || awb === "undefined") return res.status(202).json({ ignored: true });
  res.status(202).json({ accepted: true }); // answer fast, then work in the background
  startIfNew(awb, process.env.TMS_API_KEY!).catch((e) => console.error("webhook start failed:", e?.message));
});