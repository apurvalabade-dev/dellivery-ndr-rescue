import { extractPincode, normalizeDigits } from "../safety/mask.js";
import type { Addr } from "./types.js";

const PIN_PHRASE = /(?:pin\s*code|pincode|pin|पिन\s*कोड|पिनकोड|पिन|பின்\s*கோடு|பின்கோடு)\s*[:\-]?\s*\d{5,6}/gi;
const LM_PREFIX = /^(?:landmark|land mark)\s*[:\-]?\s*(.+)$/i;
const LM_NEAR = /^(?:near|nearby|opposite|opp\.?|behind|beside|next to)\s+(.+)$/i;
const LM_POST = /^(.+?)\s+(?:ke paas|ke pass|ke nazdeek|ke nazdik|के पास|के नज़दीक|के नजदीक|அருகில்|அருகே)\s*$/i;
const LM_MID = /^(.*?)\s+(?:near|nearby|opposite|behind|beside|next to)\s+(.+)$/i;

export function parseAddress(text: string) {
  const norm = normalizeDigits(text);
  const pin = extractPincode(norm);
  let t = norm.replace(PIN_PHRASE, " ");
  if (pin) t = t.replace(pin, " ");
  t = t.replace(/\s+/g, " ").trim();

  const sentences = t.split(/(?<=[.।!?])\s+/).filter(Boolean);
  let seg = sentences.reduce((best, s) => ((s.match(/,/g)?.length ?? 0) >= (best.match(/,/g)?.length ?? 0) ? s : best), sentences[0] ?? "");
  seg = seg.replace(/^[^,:]{0,30}:\s*/, "").replace(/^(?:it is|it's|its|my address is|address is|the address is)\s*:?\s*/i, "").replace(/[.।\s]+$/g, "");

  const parts = seg.split(",").map((p) => p.trim().replace(/[.।]+$/g, "")).filter((p) => p && !/^\d{5}$/.test(p));
  let landmark: string | undefined;
  const rest: string[] = [];
  for (const p of parts) {
    let m: RegExpMatchArray | null;
    if (!landmark && (m = p.match(LM_PREFIX))) landmark = m[1].trim();
    else if (!landmark && (m = p.match(LM_NEAR))) landmark = m[1].trim();
    else if (!landmark && (m = p.match(LM_POST))) landmark = m[1].trim();
    else if (!landmark && (m = p.match(LM_MID))) { landmark = m[2].trim(); if (m[1].trim()) rest.push(m[1].trim()); }
    else rest.push(p);
  }
  return { pin, line1: rest.join(", ") || undefined, landmark };
}

export function absorb(a: Addr, text: string, askedFor?: string | null): Addr {
  const p = parseAddress(text);
  const n: Addr = { ...a };
  if (p.pin) n.pincode = p.pin;
  if (!n.line1 && p.line1 && (/\d/.test(p.line1) || p.line1.includes(","))) n.line1 = p.line1;
  if (!n.landmark && p.landmark) n.landmark = p.landmark;
  const plain = text.trim().replace(/\s+/g, " ").slice(0, 120);
  if (askedFor === "landmark" && !n.landmark && !p.pin && plain) n.landmark = plain;
  if (askedFor === "line1" && !n.line1 && !p.pin && plain) n.line1 = plain;
  return n;
}

export const missing = (a: Addr) => (!a.line1 ? "line1" : !a.pincode ? "pincode" : !a.landmark ? "landmark" : null);

export const looksLikeAddress = (t: string) =>
  extractPincode(t) !== null || /\d/.test(t) ||
  /(near|opposite|landmark|flat|house|plot|road|street|nagar|apartment|colony|ke paas|के पास|அருகில்|முகவரி|पता)/i.test(t);