import ko from "@/locales/ko.json";
import en from "@/locales/en.json";
import ja from "@/locales/ja.json";
import zh from "@/locales/zh.json";
import { browserLocale } from "@/lib/app-language";
import type { AppLanguage } from "@/lib/types";

export type TranslationKey = keyof typeof ko;
export type TranslationParams = Record<string, string | number>;

type Dictionary = Record<TranslationKey, string>;

export const UI_DICTIONARIES: Record<AppLanguage, Dictionary> = {
  ko,
  en: en as Dictionary,
  ja: ja as Dictionary,
  zh: zh as Dictionary,
};

export function translate(language: AppLanguage, key: TranslationKey, params: TranslationParams = {}): string {
  const template = UI_DICTIONARIES[language][key] || UI_DICTIONARIES.ko[key] || key;
  return template.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, (token, name: string) => (
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : token
  ));
}

export function formatNumber(language: AppLanguage, value: number): string {
  return new Intl.NumberFormat(browserLocale(language)).format(value);
}

export function formatCurrency(language: AppLanguage, value: number): string {
  return new Intl.NumberFormat(browserLocale(language), {
    style: "currency",
    currency: "KRW",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDate(language: AppLanguage, value: Date | number | string): string {
  return new Intl.DateTimeFormat(browserLocale(language), { year: "numeric", month: "short", day: "numeric" }).format(new Date(value));
}

export function formatDateTime(language: AppLanguage, value: Date | number | string): string {
  return new Intl.DateTimeFormat(browserLocale(language), { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export function interpolationVariables(template: string): string[] {
  return [...template.matchAll(/\{([A-Za-z][A-Za-z0-9]*)\}/g)].map((match) => match[1]).sort();
}
