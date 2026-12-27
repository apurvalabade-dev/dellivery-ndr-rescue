import "./env.js";
import express from "express";
import { fileURLToPath } from "node:url";
import { migrate, pool } from "./db/index.js";
import { evalRouter } from "./api/eval.js";
import { api } from "./api/console.js";
import { webhookRouter } from "./api/webhook.js";
import { runDueReminders, ingestOpen } from "./agent/orchestrator.js";

// A stray rejection should be logged, not crash the whole service.
process.on("unhandledRejection", (e: any) => console.error("unhandledRejection:", e?.message ?? e));
process.on("uncaughtException", (e: any) => console.error("uncaughtException:", e?.message ?? e));

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "100kb" }));
app.get("/health", (_req, res) => { res.json({ ok: true }); });
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
app.use("/api/webhooks", webhookRouter);
app.use("/api", api);
if (process.env.EVAL_HOOKS === "1") app.use("/api/eval", evalRouter);

await migrate();
app.listen(Number(process.env.PORT ?? 3000), () => console.log("up"));

setInterval(() => { runDueReminders().catch((e) => console.error("reminders:", e?.message)); }, 30_000);

let ingesting = false;
if (process.env.AUTO_INGEST === "1") {
  setInterval(async () => {
    if (ingesting) return;
    ingesting = true;
    try {
      const { rows } = await pool.query("SELECT count(*)::int AS c FROM conversations");
      if (rows[0].c < Number(process.env.AUTO_INGEST_MAX ?? 30)) await ingestOpen(3, process.env.TMS_API_KEY!);
    } catch (e: any) { console.error("auto-ingest:", e?.message); }
    finally { ingesting = false; }
  }, 60_000);
}