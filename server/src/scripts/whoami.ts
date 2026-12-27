import "../env.js";
const key = process.env.TMS_API_KEY!;
const hosts: [string, string | undefined][] = [
  ["TMS_BASE_URL", process.env.TMS_BASE_URL],
  ["TMS_BASE_URL_ALT", process.env.TMS_BASE_URL_ALT],
];
for (const [label, base] of hosts) {
  if (!base) { console.log(label, "not set"); continue; }
  const r = await fetch(base + "/v1/ndr?status=open&per_page=1", { headers: { authorization: `Bearer ${key}` } });
  console.log(label.padEnd(18), base, "->", r.status, r.status === 200 ? "key accepted" : "key REJECTED");
}
process.exit(0);