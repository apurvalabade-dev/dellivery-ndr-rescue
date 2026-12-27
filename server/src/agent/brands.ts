export interface BrandConfig {
  tone: "friendly" | "formal";
  allowedActions: { reattempt: boolean; address: boolean; prepaid: boolean; rto: boolean };
  languages: string[] | "any";
}

const DEFAULT: BrandConfig = {
  tone: "formal",
  allowedActions: { reattempt: true, address: true, prepaid: true, rto: true },
  languages: "any",
};

// Brands not listed use DEFAULT. Override here, or set BRAND_CONFIG (JSON) in the environment, e.g.
// BRAND_CONFIG={"Plum":{"allowedActions":{"prepaid":false},"languages":["en","hi"]}}
const OVERRIDES: Record<string, Partial<BrandConfig>> = {
  Snitch: { tone: "friendly" },
  Bewakoof: { tone: "friendly" },
};

export function brandConfig(brand?: string): BrandConfig {
  let extra: Record<string, any> = {};
  try { extra = JSON.parse(process.env.BRAND_CONFIG ?? "{}"); } catch { /* ignore bad JSON */ }
  const o: any = { ...(OVERRIDES[brand ?? ""] ?? {}), ...(extra[brand ?? ""] ?? {}) };
  return { ...DEFAULT, ...o, allowedActions: { ...DEFAULT.allowedActions, ...(o.allowedActions ?? {}) } };
}