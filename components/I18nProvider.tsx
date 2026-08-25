"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { formatCurrency, formatDate, formatDateTime, formatNumber, translate, type TranslationKey, type TranslationParams } from "@/lib/i18n";
import type { AppLanguage } from "@/lib/types";

type I18nContextValue = {
  language: AppLanguage;
  t(key: TranslationKey, params?: TranslationParams): string;
  number(value: number): string;
  currency(value: number): string;
  date(value: Date | number | string): string;
  dateTime(value: Date | number | string): string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ language, children }: { language: AppLanguage; children: ReactNode }) {
  const value = useMemo<I18nContextValue>(() => ({
    language,
    t: (key, params) => translate(language, key, params),
    number: (input) => formatNumber(language, input),
    currency: (input) => formatCurrency(language, input),
    date: (input) => formatDate(language, input),
    dateTime: (input) => formatDateTime(language, input),
  }), [language]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}
