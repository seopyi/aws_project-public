import type { AppLanguage } from "@/lib/types";

export const APP_LANGUAGES: { id: AppLanguage; label: string; shortLabel: string }[] = [
  { id: "ko", label: "한국어", shortLabel: "KO" },
  { id: "en", label: "English", shortLabel: "EN" },
  { id: "ja", label: "日本語", shortLabel: "JA" },
  { id: "zh", label: "中文", shortLabel: "ZH" },
];

/** 브라우저 우선 언어 목록에서 지원 언어를 찾고, 없으면 한국어를 사용한다. */
export function detectPreferredLanguage(languages: readonly string[]): AppLanguage {
  for (const language of languages) {
    const base = language.trim().toLowerCase().split("-")[0];
    if (base === "en" || base === "ja" || base === "zh" || base === "ko") return base;
  }
  return "ko";
}

export function browserLocale(language: AppLanguage): string {
  return { ko: "ko-KR", en: "en-US", ja: "ja-JP", zh: "zh-CN" }[language];
}
