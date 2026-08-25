"use client";

import { useState } from "react";
import { FoodAllergenPicker } from "@/components/FoodAllergenPicker";
import { useI18n } from "@/components/I18nProvider";
import type { TranslationKey } from "@/lib/i18n";
import type { Diet, Profile } from "@/lib/types";

const dietOptions: { id: Diet; labelKey: TranslationKey; icon: string }[] = [
  { id: "halal", labelKey: "profile.diet.halal", icon: "☾" },
  { id: "vegetarian", labelKey: "profile.diet.vegetarian", icon: "🥬" },
  { id: "vegan", labelKey: "profile.diet.vegan", icon: "🌱" },
  { id: "no-pork", labelKey: "profile.diet.noPork", icon: "🚫" },
  { id: "no-beef", labelKey: "profile.diet.noBeef", icon: "🚫" },
];

function toggleValue<T extends string>(items: T[], item: T): T[] {
  return items.includes(item) ? items.filter((value) => value !== item) : [...items, item];
}

export function ProfileQuickEditor({ profile, onSave, onClose }: {
  profile: Profile;
  onSave(profile: Profile): void;
  onClose(): void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<Profile>(() => ({
    ...profile,
    allergies: [...profile.allergies],
    foodAllergens: [...(profile.foodAllergens ?? [])],
    diets: [...profile.diets],
  }));

  return <div className="quick-profile-backdrop" role="presentation" onMouseDown={onClose}>
    <section className="quick-profile-sheet" role="dialog" aria-modal="true" aria-labelledby="quick-profile-title" onMouseDown={(event) => event.stopPropagation()}>
      <div className="sheet-handle"/>
      <header>
        <div><small>{t("quick.eyebrow")}</small><h2 id="quick-profile-title">{t("quick.title")}</h2><p>{t("quick.lead")}</p></div>
        <button type="button" onClick={onClose} aria-label={t("quick.close")}>×</button>
      </header>
      <FoodAllergenPicker profile={draft} setProfile={setDraft}/>
      <fieldset><legend>{t("profile.diet")} <small>Diet</small></legend><div className="choice-grid diets">{dietOptions.map((option) => <button type="button" aria-pressed={draft.diets.includes(option.id)} className={draft.diets.includes(option.id) ? "selected" : ""} key={option.id} onClick={() => setDraft((current) => ({ ...current, diets: toggleValue(current.diets, option.id) }))}><span>{option.icon}</span>{t(option.labelKey)}</button>)}</div></fieldset>
      <div className="quick-profile-actions"><button className="button ghost" type="button" onClick={onClose}>{t("common.cancel")}</button><button className="button primary" type="button" onClick={() => onSave(draft)}>{t("quick.save")}</button></div>
    </section>
  </div>;
}
