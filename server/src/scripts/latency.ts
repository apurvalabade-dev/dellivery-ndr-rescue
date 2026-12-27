import "../env.js";
import { classify } from "../agent/classify.js";
import { anthropicLLM } from "../agent/llm.js";

const models = process.argv.slice(2);
for (const m of models) {
  process.env.LLM_MODEL = m;
  process.env.LLM_FALLBACK_MODEL = "";
  for (const text of ["parso subah aa jana", "நாளை மாலை வாருங்கள்", "I want a refund"]) {
    const t0 = Date.now();
    const r = await classify(text, anthropicLLM);
    console.log(m.padEnd(26), String(Date.now() - t0).padStart(6) + "ms", JSON.stringify(r));
  }
}
process.exit(0);