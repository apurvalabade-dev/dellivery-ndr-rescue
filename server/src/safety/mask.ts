// Convert Devanagari and Tamil digits to ASCII so regexes catch them.
export function normalizeDigits(s: string): string {
  return s
    .replace(/[\u0966-\u096F]/g, (c) => String(c.charCodeAt(0) - 0x0966))
    .replace(/[\u0BE6-\u0BEF]/g, (c) => String(c.charCodeAt(0) - 0x0BE6));
}

const PATTERNS: [string, RegExp][] = [
  ["EMAIL", /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  ["ID", /(?<!\d)\d{4}\s\d{4}\s\d{4}(?!\d)/g], // Aadhaar-style
  ["PHONE", /(?<!\d)(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g],
  ["PIN", /(?<!\d)[1-9]\d{5}(?!\d)/g],
];

export function maskPII(input: string): { masked: string; map: Record<string, string> } {
  let masked = normalizeDigits(input);
  const map: Record<string, string> = {};
  for (const [label, re] of PATTERNS) {
    let n = 0;
    masked = masked.replace(re, (m) => {
      const token = `<${label}_${++n}>`;
      map[token] = m;
      return token;
    });
  }
  return { masked, map };
}

export function extractPincode(input: string): string | null {
  return normalizeDigits(input).match(/(?<!\d)[1-9]\d{5}(?!\d)/)?.[0] ?? null;
}

// For logs: mask everything, drop the map.
export const forLog = (s: string) => maskPII(s).masked;