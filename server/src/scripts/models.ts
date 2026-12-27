import "../env.js";

const key = process.env.LLM_API_KEY!;
const names = [
  "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-2.5-flash",
  "gemini-2.5-flash-lite", "gemini-2.5-pro", "gemini-3-flash-preview",
  "gemini-3.5-flash", "gemini-3.1-flash-lite",
];

for (const m of names) {
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply with the word ok" }] }] }),
    });
    const j: any = await res.json().catch(() => ({}));
    const text = j.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("");
    console.log(m.padEnd(28), res.status, res.ok ? `OK -> ${text}` : (j.error?.message ?? "").slice(0, 140));
  } catch (e) {
    console.log(m.padEnd(28), "NETWORK ERROR", (e as Error).message);
  }
}
process.exit(0);