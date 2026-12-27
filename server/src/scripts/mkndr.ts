import "../env.js";
for (const reason of ["CUSTOMER_NOT_REACHABLE", "FUTURE_DELIVERY_REQUESTED", "COD_NOT_READY", "CUSTOMER_REFUSED", "ADDRESS_ISSUE"]) {
  const res = await fetch(process.env.TMS_BASE_URL + "/v1/sandbox/ndr", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.TMS_API_KEY}` },
    body: JSON.stringify({ reason_code: reason, language: "en", customer_name: "Test User" }),
  });
  const j: any = await res.json().catch(() => ({}));
  console.log(reason.padEnd(28), res.status, j.awb ?? JSON.stringify(j).slice(0, 100));
}
process.exit(0);