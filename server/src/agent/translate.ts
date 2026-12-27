import { T, hasNative, render, fill } from "./templates.js";
import type { LLM } from "./llm.js";
import type { ReplyKey } from "./types.js";

const cache = new Map<string, string>(); // key:lang -> translated template
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();

const SYSTEM =
  "You translate short customer-service messages. Translate the message into the requested language: " +
  "an ISO 639-1 code, or 'hinglish' meaning Hindi written in Latin letters. Keep every {placeholder} " +
  "and any all-caps command word (YES, PREPAID) exactly as written. Do not add, remove or change any " +
  "information, offer or promise. Output only the translation.";

export interface Rendered { text: string; translated: boolean; ok: boolean }

export async function renderAny(
  key: ReplyKey, lang: string, params: Record<string, string>, llm: LLM,
): Promise<Rendered> {
  if (hasNative(key, lang)) return { text: render(key, lang, params), translated: false, ok: true };

  const english = T[key].en;
  const ck = `${key}:${lang}`;
  let tpl = cache.get(ck);
  if (!tpl) {
    try {
      const out = (await llm(SYSTEM, `Language code: ${lang}\n\nMessage:\n${english}`)).trim();
      const sane = out.length > 0 && out.length < english.length * 4 + 40 && holes(out) === holes(english);
      if (!sane) return { text: render(key, "en", params), translated: false, ok: false };
      cache.set(ck, out);
      tpl = out;
    } catch {
      return { text: render(key, "en", params), translated: false, ok: false };
    }
  }
  return { text: fill(tpl, params), translated: true, ok: true };
}

export const _clearTranslationCache = () => cache.clear(); // for tests