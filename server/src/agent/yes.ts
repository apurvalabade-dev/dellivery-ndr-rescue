const POS = new Set(["yes","y","yeah","yep","yup","ok","okay","okk","sure","confirm","confirmed","correct","right","haan","han","haa","ha","haanji","hanji","ji","sahi","theek","thik","tik","done","bilkul","हाँ","हां","हा","ठीक","सही","जी","बिल्कुल","ஆம்","சரி","ஆமாம்","ஓகே","சரியாக"]);
const FILLER = new Set(["hai","hain","h","is","that","it","please","pls","thanks","thank","you","है","हैं","ஆகும்"]);
export function isYes(s: string): boolean {
  const toks = s.toLowerCase().replace(/[.,!?;:।'"()\[\]]/g, " ").split(/\s+/).filter(Boolean);
  if (!toks.length || toks.length > 6) return false;
  return toks.every((t) => POS.has(t) || FILLER.has(t)) && toks.some((t) => POS.has(t));
}