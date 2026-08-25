"use client";

import { useState } from "react";
import { APP_LANGUAGES } from "@/lib/app-language";
import { type ConsentPreferences } from "@/lib/consent-storage";
import { translate } from "@/lib/i18n";
import { DEFAULT_TRIP_DAYS, MAX_TRIP_DAYS, MIN_TRIP_DAYS, normalizeTripDays } from "@/lib/profile-storage";
import type { AppLanguage } from "@/lib/types";

export interface OnboardingPreferences {
  rememberProfile: boolean;
  tripDays: number;
}

export function SafetyConsentGate({ language, initialPreferences, initialOnboarding, onLanguageChange, onAgree, onClose }: {
  language: AppLanguage;
  initialPreferences?: ConsentPreferences;
  initialOnboarding?: OnboardingPreferences;
  onLanguageChange(language: AppLanguage): void;
  onAgree(preferences: ConsentPreferences, onboarding: OnboardingPreferences): void;
  onClose?(): void;
}) {
  const [safetyChecked, setSafetyChecked] = useState(false);
  const [profileChecked, setProfileChecked] = useState(false);
  const [locationChecked, setLocationChecked] = useState(initialPreferences?.locationSharing ?? false);
  const [rememberProfile, setRememberProfile] = useState(initialOnboarding?.rememberProfile ?? true);
  const [tripDays, setTripDays] = useState(initialOnboarding?.tripDays ?? DEFAULT_TRIP_DAYS);
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  const points = [
    { icon: "!", title: "consent.safety.title", body: "consent.safety.body", optional: false },
    { icon: "🧾", title: "consent.profile.title", body: "consent.profile.body", optional: false },
    { icon: "⌖", title: "consent.location.title", body: "consent.location.body", optional: true },
    { icon: "🔒", title: "consent.storage.title", body: "consent.storage.body", optional: false },
  ] as const;

  return <div className="consent-backdrop" role="presentation">
    <section className="consent-gate" role="dialog" aria-modal="true" aria-labelledby="consent-title">
      {onClose && <button className="consent-review-close" type="button" onClick={onClose} aria-label={t("common.close")}>×</button>}
      <div className="consent-language" role="group" aria-label="Language">
        {APP_LANGUAGES.map((option) => <button type="button" className={language === option.id ? "selected" : ""} aria-pressed={language === option.id} key={option.id} onClick={() => onLanguageChange(option.id)}>{option.shortLabel}</button>)}
      </div>
      <header><span aria-hidden="true">🛟</span><div><small>{t("consent.eyebrow")}</small><h2 id="consent-title">{t("consent.title")}</h2></div></header>
      <p className="consent-lead">{t("consent.lead")}</p>
      <section className="onboarding-trip" aria-label={t("consent.trip")}>
        <label><span>{t("consent.trip")}</span><span className="trip-number"><input type="number" min={MIN_TRIP_DAYS} max={MAX_TRIP_DAYS} inputMode="numeric" value={tripDays} onChange={(event) => setTripDays(normalizeTripDays(Number(event.target.value)))} />{t("consent.dayUnit")}</span></label>
        <label className="onboarding-remember"><span><strong>{t("consent.remember")}</strong><small>{t("consent.rememberHelp")}</small></span><input type="checkbox" checked={rememberProfile} onChange={(event) => setRememberProfile(event.target.checked)} /></label>
      </section>
      <ul className="consent-points">
        {points.map((point) => <li key={point.title}><span aria-hidden="true">{point.icon}</span><div><strong>{t(point.title)}{"optional" in point && point.optional ? ` · ${t("common.optional")}` : ""}</strong><small>{t(point.body)}</small></div></li>)}
      </ul>
      <label className="consent-agree"><input type="checkbox" checked={safetyChecked} onChange={(event) => setSafetyChecked(event.target.checked)} /><span>{t("consent.safetyAgree")}</span></label>
      <label className="consent-agree"><input type="checkbox" checked={profileChecked} onChange={(event) => setProfileChecked(event.target.checked)} /><span>{t("consent.profileAgree")}</span></label>
      <label className="consent-agree optional"><input type="checkbox" checked={locationChecked} onChange={(event) => setLocationChecked(event.target.checked)} /><span>{t("consent.locationAgree")}</span></label>
      <button className="button primary full" type="button" disabled={!safetyChecked || !profileChecked} onClick={() => onAgree({ locationSharing: locationChecked }, { rememberProfile, tripDays })}>{t("consent.start")}</button>
      <small className="consent-footnote">{t("consent.footnote")}</small>
    </section>
  </div>;
}
