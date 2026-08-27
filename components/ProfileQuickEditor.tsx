"use client";

import { useState } from "react";
import { FoodAllergenPicker } from "@/components/FoodAllergenPicker";
import { DietaryNeedsPicker } from "@/components/DietaryNeedsPicker";
import { useI18n } from "@/components/I18nProvider";
import type { Profile } from "@/lib/types";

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
      <DietaryNeedsPicker profile={draft} setProfile={setDraft}/>
      <div className="quick-profile-actions"><button className="button ghost" type="button" onClick={onClose}>{t("common.cancel")}</button><button className="button primary" type="button" onClick={() => onSave(draft)}>{t("quick.save")}</button></div>
    </section>
  </div>;
}
