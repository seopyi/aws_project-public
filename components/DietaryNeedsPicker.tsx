"use client";

import type { Dispatch, SetStateAction } from "react";
import { useI18n } from "@/components/I18nProvider";
import type { TranslationKey } from "@/lib/i18n";
import type { Diet, Profile } from "@/lib/types";

const DIET_OPTIONS: { id: Diet; labelKey: TranslationKey; icon: string }[] = [
  { id: "vegetarian", labelKey: "profile.diet.vegetarian", icon: "🥬" },
  { id: "vegan", labelKey: "profile.diet.vegan", icon: "🌱" },
  { id: "no-pork", labelKey: "profile.diet.noPork", icon: "🚫" },
  { id: "no-beef", labelKey: "profile.diet.noBeef", icon: "🚫" },
];

export function DietaryNeedsPicker({ profile, setProfile }: {
  profile: Profile;
  setProfile: Dispatch<SetStateAction<Profile>>;
}) {
  const { t } = useI18n();

  function toggle(diet: Diet) {
    setProfile((current) => ({
      ...current,
      diets: current.diets.includes(diet)
        ? current.diets.filter((item) => item !== diet)
        : [...current.diets, diet],
    }));
  }

  return <fieldset>
    <legend>{t("profile.diet")} <small>Diet</small></legend>
    <div className="choice-grid diets">
      {DIET_OPTIONS.map((option) => <button
        type="button"
        aria-pressed={profile.diets.includes(option.id)}
        className={profile.diets.includes(option.id) ? "selected" : ""}
        key={option.id}
        onClick={() => toggle(option.id)}
      ><span>{option.icon}</span>{t(option.labelKey)}</button>)}
    </div>
  </fieldset>;
}
