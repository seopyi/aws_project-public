"use client";

import { useI18n } from "@/components/I18nProvider";
import type { IngredientAllergenSource, JudgedMenu, Profile } from "@/lib/types";
import type { TranslationKey } from "@/lib/i18n";
import { evidenceLabelKey, evidenceLimitationKey } from "@/lib/evidence-policy";
import { summarizePersonalAllergenRisk, type PersonalAllergenMatch } from "@/lib/personal-allergen-summary";

const SOURCE_KEYS: Record<IngredientAllergenSource, TranslationKey> = {
  "rda-menugen": "evidence.source.rdaMenugen",
  "reference-db": "evidence.source.referenceDb",
  "ingredient-db": "evidence.source.ingredientDb",
  taxonomy: "evidence.source.taxonomy",
  "ai-estimate": "evidence.source.aiEstimate",
};

function MatchList({ matches, language }: { matches: PersonalAllergenMatch[]; language: Profile["language"] }) {
  const { t } = useI18n();
  return <div className="finding-list">
    {matches.slice(0, 8).map((match) => <article className="finding" key={match.allergen}>
      <div className="finding-summary">
        {/* 기준 데이터 확인 여부가 곧 avoid/ask를 가르는 기준이라, 판정과 같은 값을 그대로 보여준다. */}
        <span className={`likelihood ${match.verified ? "high" : "possible"}`}>
          {t(match.verified ? "evidence.verified" : "evidence.unverified")}
        </span>
        <strong>{language === "ko" ? match.labelKo : match.labelEn}{language === "ko" && <small>{match.labelEn}</small>}</strong>
      </div>
      <ul>{match.ingredients.slice(0, 3).map((ingredient) => <li key={ingredient.name}>
        <b>{language === "ko" ? ingredient.name : ingredient.nameEn}</b>
        <span>{[t(SOURCE_KEYS[ingredient.source]), ingredient.detail].filter(Boolean).join(" · ")}</span>
      </li>)}</ul>
    </article>)}
  </div>;
}

/**
 * 판정 근거 패널.
 *
 * 판정에 이미 사용한 `menu.ingredients`만 읽는다. 예전에는 재료 이름만 서버로 보내
 * 별도 엔진이 알레르겐을 처음부터 다시 계산했고, 그 결과가 `menu.verdict`와 어긋날 수 있었다.
 */
export function AllergenEvidencePanel({ menu, profile }: { menu: JudgedMenu; profile: Profile }) {
  const { t } = useI18n();
  const canCompareKnownConflicts = menu.evidence.capabilities.canCompareKnownConflicts;
  const summary = summarizePersonalAllergenRisk(menu, profile);

  return <section className={`allergen-evidence ${summary.tone}`} aria-labelledby="allergen-evidence-title">
    <div className="evidence-heading">
      <div>
        <span>{summary.icon}</span>
        <div>
          <h3 id="allergen-evidence-title">{t("evidence.title")}</h3>
          <p>{t("evidence.lead")}</p>
        </div>
      </div>
      {summary.matches.length > 0 && <small>{t("evidence.warningCount", { count: summary.matches.length })}</small>}
    </div>

    {menu.evidence.level !== "generic-dish-reference" && <div className={`evidence-scope-row ${menu.evidence.level}`}>
      <div><strong>{t(evidenceLabelKey(menu.evidence.level))}</strong><p>{t(evidenceLimitationKey(menu.evidence.level))}</p></div>
    </div>}

    {!canCompareKnownConflicts && <div className="restaurant-warning">
      <p><strong>{t("evidence.unverifiedWarning")}</strong>{t(evidenceLimitationKey(menu.evidence.level))}</p>
    </div>}

    {canCompareKnownConflicts && <>
      <div className={`personal-allergen-summary ${summary.tone}`} role="status">
        <span>{summary.icon}</span>
        <div>
          <strong>{t(summary.titleKey, summary.params)}</strong>
          <p>{t(summary.descriptionKey, summary.params)}</p>
        </div>
      </div>

      {summary.matches.length > 0 && <section className="personal-allergen-matches" aria-label={t("evidence.matchesAria")}>
        <h4>{t("evidence.matches")}</h4>
        <MatchList matches={summary.matches} language={profile.language}/>
      </section>}
    </>}
  </section>;
}
