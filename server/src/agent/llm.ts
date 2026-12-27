import { AsyncLocalStorage } from "node:async_hooks";

export type LLM = (system: string, user: string) => Promise<string>;

export const usage = { calls: 0, inTok: 0, outTok: 0 }; // whole process, used by evalrun
export const usageStore = new AsyncLocalStorage<{ calls: number; inTok: number; outTok: number }>(); // per message

function record(inTok: number, outTok: number) {
  usage.calls++; usage.inTok += inTok; usage.outTok += outTok;
  const u = usageStore.getStore();
  if (u) { u.calls++; u.inTok += inTok; u.outTok += outTok; }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const anthropic: LLM = async (system, user) => {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.LLM_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: process.env.LLM_MODEL ?? "claude-haiku-5-5",
      max_tokens: 300,
      system,
      messages: [{ role: "user", content: user }],
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}`);
  const data: any = await res.json();
  record(data.usage?.input_tokens ?? 0, data.usage?.output_tokens ?? 0);
  return data.content?.map((b: any) => b.text ?? "").join("") ?? "";
};

async function geminiCall(model: string, system: string, user: string, ms: number) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.LLM_API_KEY! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { maxOutputTokens: 1024, temperature: 0 },
    }),
    signal: AbortSignal.timeout(ms),
  });
  if (!res.ok) {
    const body = (await res.text()).slice(0, 200);
    throw Object.assign(new Error(`LLM ${res.status} model=[${model}] ${body}`), { status: res.status });
  }
  const data: any = await res.json();
  record(
    data.usageMetadata?.promptTokenCount ?? 0,
    (data.usageMetadata?.candidatesTokenCount ?? 0) + (data.usageMetadata?.thoughtsTokenCount ?? 0),
  );
  return data.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
}

const gemini: LLM = async (system, user) => {
  const models = [process.env.LLM_MODEL!, process.env.LLM_FALLBACK_MODEL].filter(Boolean) as string[];
  let lastErr: unknown;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await geminiCall(model, system, user, model === models[0] ? 6_000 : 12_000);
      } catch (e: any) {
        lastErr = e;
        if (e?.status === 429 || e?.status === 503) { await sleep(1500 * (attempt + 1)); continue; }
        break; // other errors: go straight to the fallback model
      }
    }
  }
  throw lastErr;
};

export const anthropicLLM: LLM = (s, u) =>
  (process.env.LLM_PROVIDER === "gemini" ? gemini : anthropic)(s, u);