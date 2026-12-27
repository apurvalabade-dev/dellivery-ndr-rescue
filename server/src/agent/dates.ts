// Plain-rule day words, used only when the LLM is unavailable.
const LATIN: [RegExp, number][] = [
  [/\b(day after tomorrow|parso|parson)\b/i, 2],
  [/\b(tomorrow|tmrw|tomorow|kal)\b/i, 1],
  [/\b(today|aaj)\b/i, 0],
];
const NATIVE: [RegExp, number][] = [
  [/(परसों|परसो|நாளை மறுநாள்)/, 2],
  [/(कल|நாளை)/, 1],
  [/(आज|இன்று)/, 0],
];

export function detectDayOffset(text: string): number | null {
  for (const [re, n] of [...LATIN, ...NATIVE]) if (re.test(text)) return n;
  return null;
}

export const addDays = (d: string, k: number) => {
  const x = new Date(d + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + k);
  return x.toISOString().slice(0, 10);
};