import "../env.js";
import { anthropicLLM } from "../agent/llm.js";

try {
  const out = await anthropicLLM("Reply with exactly: {\"ok\":true}", "ping");
  console.log("LLM replied:", JSON.stringify(out));
} catch (e) {
  console.error("LLM ERROR:", e);
}
process.exit(0);