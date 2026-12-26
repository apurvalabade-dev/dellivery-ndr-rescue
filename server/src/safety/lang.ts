export type Script = "devanagari" | "tamil" | "latin";

export function detectScript(s: string): Script {
  if (/[\u0900-\u097F]/.test(s)) return "devanagari";
  if (/[\u0B80-\u0BFF]/.test(s)) return "tamil";
  return "latin";
}

// Whole-message match avoids false positives like "don't stop at the gate".
export function isOptOut(s: string): boolean {
  const t = s.trim().toLowerCase().replace(/[.!\s]+$/g, "");
  if (["stop", "unsubscribe", "opt out", "opt-out", "optout"].includes(t)) return true;
  const words = t.split(/\s+/);
  return words[0] === "stop" && words.length <= 4;
}