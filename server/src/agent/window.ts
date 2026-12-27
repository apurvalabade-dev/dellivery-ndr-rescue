import type { Window } from "./types.js";

const W: [RegExp, Window][] = [
  [/(subah|subha|subhah|sabah|morning|सुबह|காலை)/i, "morning"],
  [/(dopahar|dophar|dupahar|afternoon|दोपहर|மதியம்)/i, "afternoon"],
  [/(shaam|sham|evening|शाम|மாலை)/i, "evening"],
];

export function detectWindow(text: string): Window | null {
  for (const [re, w] of W) if (re.test(text)) return w;
  return null;
}