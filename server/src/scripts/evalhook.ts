import "../env.js";

const [base, awb, ...msgs] = process.argv.slice(2);
const post = async (p: string, b: unknown) => {
  const r = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};

const s = await post("/api/eval/conversations", { awb, tms_api_key: process.env.TMS_API_KEY });
console.log(s.status, JSON.stringify(s.body));
const id = (s.body as any).conversation_id;
for (const m of msgs) {
  const r = await post(`/api/eval/conversations/${id}/messages`, { text: m });
  console.log("YOU:", m, "\n ", r.status, JSON.stringify(r.body));
}
process.exit(0);