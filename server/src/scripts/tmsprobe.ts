// Plain fetch, no env needed.
const find = (o: any): string | undefined => {
  if (typeof o === "string") return o.startsWith("tms_") ? o : undefined;
  if (o && typeof o === "object") for (const v of Object.values(o)) { const r = find(v); if (r) return r; }
};
for (const base of process.argv.slice(2)) {
  console.log("==", base);
  try {
    const docs = await (await fetch(base + "/")).text();
    console.log("docs start:", JSON.stringify(docs.slice(0, 40)));
    const t = await fetch(base + "/v1/sandbox/tenants", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "apu-probe" }) });
    const tj: any = await t.json().catch(() => ({}));
    const key = find(tj);
    console.log("create key:", t.status, key ? "got a key" : JSON.stringify(tj).slice(0, 120));
    if (!key) continue;
    const r = await fetch(base + "/v1/ndr?status=open&per_page=1", { headers: { authorization: `Bearer ${key}` } });
    const rj: any = await r.json().catch(() => ({}));
    console.log("list ndr:", r.status, "total:", rj.total, "awb prefix:", String(rj.data?.[0]?.awb ?? "").slice(0, 6));
    console.log("key for this host:", key);
  } catch (e) { console.log("FAILED:", (e as Error).message); }
}
process.exit(0);