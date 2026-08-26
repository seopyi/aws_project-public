import ko from "@/locales/ko.json";
import en from "@/locales/en.json";
import ja from "@/locales/ja.json";
import zh from "@/locales/zh.json";
import { browserLocale } from "@/lib/app-language";
import { ApiFailure, isApiErrorCode } from "@/lib/api-error";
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

/**
 * 서버가 준 오류 코드를 앱 언어 문장으로 바꾼다.
 *
 * 서버는 문장을 만들지 않으므로 화면이 언제나 사용자의 언어로 문구를 고른다.
 * 사전에 없는 코드는 화면이 정한 기본 문구로 접어, 코드 문자열이 그대로 노출되지 않게 한다.
 */
export function translateApiError(language: AppLanguage, code: unknown, fallbackKey: TranslationKey): string {
  if (!isApiErrorCode(code)) return translate(language, fallbackKey);
  const key = `api.error.${code}` as TranslationKey;
  return Object.prototype.hasOwnProperty.call(UI_DICTIONARIES.ko, key)
    ? translate(language, key)
    : translate(language, fallbackKey);
}

/**
 * 실패 원인을 앱 언어 문구로 바꾼다.
 *
 * 서버 코드를 옮겨 온 `ApiFailure`만 코드별 문구를 쓰고, 그 밖의 예외는 화면이 정한
 * 기본 문구로 접는다. 어떤 경로로도 서버·브라우저가 만든 원문이 사용자에게 닿지 않는다.
 */
export function translateApiFailure(language: AppLanguage, error: unknown, fallbackKey: TranslationKey): string {
  return error instanceof ApiFailure ? translateApiError(language, error.code, fallbackKey) : translate(language, fallbackKey);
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
