import type { KFoodLocale } from "@/lib/types";

export interface TranslationCandidate {
  name: string;
  description?: string;
  count: number;
  sourceRef: string;
}

const KNOWN_ENGLISH_PATTERNS: Record<string, RegExp> = {
  "육회": /\b(yukhoe|beef|tartare)\b/i,
  "김치": /\bkimchi\b/i,
  "비빔밥": /\b(bibimbap|mixed rice)\b/i,
  "떡볶이": /\b(tteokbokki|rice cake)\b/i,
  "불고기": /\b(bulgogi|beef)\b/i,
  "삼계탕": /\b(samgyetang|ginseng chicken)\b/i,
  "잡채": /\b(japchae|glass noodle)\b/i,
  "곱창": /\b(gopchang|intestine)\b/i,
  "순대": /\b(sundae|blood sausage)\b/i,
  "타임": /\bthyme\b/i,
};

export function chooseTranslationCandidate(candidates: TranslationCandidate[]): {
  candidate: TranslationCandidate;
  candidateCount: number;
  confidence: number;
} | undefined {
  if (candidates.length === 0) return undefined;
  const ordered = [...candidates].sort((a, b) =>
    b.count - a.count
      || a.name.localeCompare(b.name, "en")
      || (a.description ?? "").localeCompare(b.description ?? "", "en"));
  const total = ordered.reduce((sum, item) => sum + item.count, 0);
  return {
    candidate: ordered[0],
    candidateCount: ordered.length,
    confidence: total === 0 ? 0 : ordered[0].count / total,
  };
}

export function translationValidationFlags(
  sourceNameKo: string,
  translatedName: string,
  locale: KFoodLocale,
  candidateCount = 1,
  confidence = 1,
): string[] {
  const flags: string[] = [];
  const value = translatedName.trim();
  if (!value) flags.push("empty-name");
  if (/^[\d\s.,+-]+$/.test(value)) flags.push("numeric-only");
  if (value.length > 200) flags.push("unusually-long");
  if (locale !== "ko" && /[가-힣]/.test(value)) flags.push("contains-korean");
  if (candidateCount > 1) flags.push("multiple-source-candidates");
  if (confidence < 0.8) flags.push("low-source-agreement");
  if (locale === "en") {
    const pattern = KNOWN_ENGLISH_PATTERNS[sourceNameKo.replace(/\s+/g, "")];
    if (pattern && !pattern.test(value)) flags.push("known-food-mismatch");
  }
  return flags;
}
