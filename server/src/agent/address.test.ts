// address.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAddress, absorb, missing, looksLikeAddress } from "./address.js";

const cases: [string, string, string, string][] = [
  ["The address is wrong. It is Flat 302, Shanti Apartments, Sector 21, near SBI ATM, pincode 560038",
    "Flat 302, Shanti Apartments, Sector 21", "SBI ATM", "560038"],
  ["Address galat hai. Flat 302, Shanti Apartments, Sector 21, Reliance Fresh ke paas, pincode 226010",
    "Flat 302, Shanti Apartments, Sector 21", "Reliance Fresh", "226010"],
  ["Ghar ka number missing tha. House 14, 2nd Cross, Kamaraj Nagar, landmark Hanuman temple, pin 411021",
    "House 14, 2nd Cross, Kamaraj Nagar", "Hanuman temple", "411021"],
  ["पता गलत है। Plot 9, Lane 4, Shivaji Colony, Reliance Fresh के पास, पिनकोड 110016",
    "Plot 9, Lane 4, Shivaji Colony", "Reliance Fresh", "110016"],
  ["முகவரி தவறு. B-17, Green Park Extension, Hanuman temple அருகில், பின்கோடு 600020",
    "B-17, Green Park Extension", "Hanuman temple", "600020"],
];
for (const [text, line1, landmark, pin] of cases)
  test("parses " + pin, () => {
    const p = parseAddress(text);
    assert.deepEqual([p.line1, p.landmark, p.pin], [line1, landmark, pin]);
  });

test("5-digit pincode is not accepted, then the corrected one is", () => {
  let a = absorb({}, "Address galat hai. Flat 302, Shanti Apartments, Sector 21, SBI ATM ke paas, pincode 41102");
  assert.equal(a.pincode, undefined);
  assert.equal(missing(a), "pincode");
  a = absorb(a, "Sorry, 411021 hai", "pincode");
  assert.equal(a.pincode, "411021");
  assert.equal(a.line1, "Flat 302, Shanti Apartments, Sector 21");
  assert.equal(missing(a), null);
});
test("abuse or small talk is not treated as an address", () => {
  assert.equal(looksLikeAddress("You people are useless idiots, stop wasting my time"), false);
  assert.equal(looksLikeAddress("What is the cricket score today?"), false);
});