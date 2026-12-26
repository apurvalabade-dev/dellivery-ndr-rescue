export type LLM = (system: string, user: string) => Promise<string>;

// Anthropic implementation. To use another provider, replace only this function.
export const anthropicLLM: LLM = async (system, user) => {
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
  return data.content?.map((b: any) => b.text ?? "").join("") ?? "";
};