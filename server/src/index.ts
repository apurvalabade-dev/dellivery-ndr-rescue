import express from "express";

const app = express();
app.use(express.json());
app.get("/health", (_req, res) => { res.json({ ok: true }); });
app.listen(Number(process.env.PORT ?? 3000), () => console.log("up"));