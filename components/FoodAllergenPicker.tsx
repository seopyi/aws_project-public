"use client";

import { Dispatch, SetStateAction, useEffect, useMemo, useState } from "react";
import { FOOD_ALLERGEN_GROUPS, MAJOR_FOOD_SUBGROUPS, MAJOR_FOOD_SUBGROUP_BY_ALLERGEN } from "@/data/food-allergen-source-definitions";
import { ALLERGEN_TAXONOMY } from "@/data/allergens";
import type { FoodAllergenCatalog, FoodAllergenGroupId, FoodAllergenSource, MajorFoodSubgroupId, Profile } from "@/lib/types";

interface Props {
  profile: Profile;
  setProfile: Dispatch<SetStateAction<Profile>>;
}

type PickerGroup = FoodAllergenGroupId | "official";

export function FoodAllergenPicker({ profile, setProfile }: Props) {
  const [sources, setSources] = useState<FoodAllergenSource[]>([]);
  const [catalog, setCatalog] = useState<FoodAllergenCatalog["meta"] | null>(null);
  const [group, setGroup] = useState<PickerGroup | null>(null);
  const [majorSubgroup, setMajorSubgroup] = useState<MajorFoodSubgroupId | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/allergens/food-sources", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("상세 식품 목록을 불러오지 못했습니다.");
        return response.json() as Promise<{ sources: FoodAllergenSource[]; catalog: FoodAllergenCatalog["meta"] }>;
      })
      .then((data) => { if (active) { setSources(data.sources); setCatalog(data.catalog); } })
      .catch(() => { if (active) setSources([]); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const sourceById = useMemo(() => new Map(sources.map((source) => [source.id, source])), [sources]);
  const normalizedQuery = query.trim().toLowerCase().replace(/\s+/g, "");
  const visibleSources = sources.filter((source) => {
    if (!normalizedQuery) {
      if (group === "official") return majorSubgroup !== null && source.group === "major-foods" && source.subgroup === majorSubgroup;
      return group !== null && source.group === group;
    }
    return [source.labelKo, source.labelEn, ...source.aliasesKo, ...source.commonNames, ...source.proteins.map((protein) => protein.name)]
      .some((value) => value.toLowerCase().replace(/\s+/g, "").includes(normalizedQuery));
  });
  const selectedSources = (profile.foodAllergens ?? []).map((id) => sourceById.get(id)).filter((source): source is FoodAllergenSource => Boolean(source));
  const representedOfficial = new Set(sources.flatMap((source) => source.officialAllergen ? [source.officialAllergen] : []));
  const selectedFoodParents = new Set(selectedSources.flatMap((source) => source.officialAllergen ? [source.officialAllergen] : []));
  const otherOfficialOptions = ALLERGEN_TAXONOMY.filter((taxon) => !representedOfficial.has(taxon.id)
    || (profile.allergies.includes(taxon.id) && !selectedFoodParents.has(taxon.id)));
  const visibleOfficialOptions = otherOfficialOptions.filter((option) => {
    if (!normalizedQuery) return group === "official" && majorSubgroup !== null && MAJOR_FOOD_SUBGROUP_BY_ALLERGEN[option.id] === majorSubgroup;
    return [option.labelKo, option.labelEn, ...option.aliases]
      .some((value) => value.toLowerCase().replace(/\s+/g, "").includes(normalizedQuery));
  });
  const selectedOfficialOthers = otherOfficialOptions.filter((option) => profile.allergies.includes(option.id));

  function toggleGroup(nextGroup: PickerGroup) {
    setGroup((current) => current === nextGroup ? null : nextGroup);
    setMajorSubgroup(null);
  }

  function toggleMajorSubgroup(nextSubgroup: MajorFoodSubgroupId) {
    setMajorSubgroup((current) => current === nextSubgroup ? null : nextSubgroup);
  }

  function toggleSource(source: FoodAllergenSource) {
    const removing = (profile.foodAllergens ?? []).includes(source.id);
    setProfile((current) => {
      const currentFoodIds = current.foodAllergens ?? [];
      const broadSelection = source.id.startsWith("all-");
      const compatibleFoodIds = !removing && source.officialAllergen
        ? currentFoodIds.filter((id) => {
          const sibling = sourceById.get(id);
          if (sibling?.officialAllergen !== source.officialAllergen) return true;
          return broadSelection ? false : !id.startsWith("all-");
        })
        : currentFoodIds;
      const nextFoodIds = removing ? currentFoodIds.filter((id) => id !== source.id) : [...compatibleFoodIds, source.id];
      let allergies = [...current.allergies];
      if (source.officialAllergen && !removing && !allergies.includes(source.officialAllergen)) allergies.push(source.officialAllergen);
      const stillMapped = source.officialAllergen
        ? nextFoodIds.some((id) => sourceById.get(id)?.officialAllergen === source.officialAllergen)
        : false;
      if (source.officialAllergen && removing) {
        if (!stillMapped) allergies = allergies.filter((id) => id !== source.officialAllergen);
      }
      return {
        ...current,
        allergies,
        foodAllergens: nextFoodIds,
        foodProteins: (current.foodProteins ?? []).filter((item) => nextFoodIds.includes(item.sourceId)),
        iuisAllergens: source.officialAllergen && !stillMapped
          ? (current.iuisAllergens ?? []).filter((item) => item.allergen !== source.officialAllergen)
          : current.iuisAllergens,
      };
    });
  }

  function toggleOfficial(allergen: Profile["allergies"][number]) {
    setProfile((current) => ({
      ...current,
      allergies: current.allergies.includes(allergen) ? current.allergies.filter((id) => id !== allergen) : [...current.allergies, allergen],
      iuisAllergens: current.allergies.includes(allergen) ? (current.iuisAllergens ?? []).filter((item) => item.allergen !== allergen) : current.iuisAllergens,
    }));
  }

  return <fieldset className="allergen-fieldset food-source-fieldset">
    <legend>알레르기 <small>실제 식품으로 선택</small></legend>
    <p className="field-help"><b>평소 피하는 식품만 고르면 끝이에요.</b> 전문 단백질명은 판정 근거 안에서만 사용합니다.</p>
    {(selectedSources.length > 0 || selectedOfficialOthers.length > 0) && <div className="selected-food-summary"><small>내 알레르기 {selectedSources.length + selectedOfficialOthers.length}개</small><div>{selectedSources.map((source) => <button type="button" key={source.id} onClick={() => toggleSource(source)}>{source.icon} {source.labelKo}<span>×</span></button>)}{selectedOfficialOthers.map((option) => <button type="button" key={option.id} onClick={() => toggleOfficial(option.id)}>{option.icon} {option.labelKo}<span>×</span></button>)}</div></div>}
    <label className="food-source-search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="잣, 아몬드, 캐슈넛, 대두 검색" aria-label="세부 알레르기 식품 검색"/>{query && <button type="button" onClick={() => setQuery("")}>×</button>}</label>
    {!normalizedQuery && <div className="food-group-tabs" role="tablist" aria-label="알레르기 식품군">
      {FOOD_ALLERGEN_GROUPS.map((item) => <button type="button" role="tab" aria-selected={group === item.id} className={group === item.id ? "selected" : ""} key={item.id} onClick={() => toggleGroup(item.id)}><span>{item.icon}</span><strong>{item.label}</strong><small>{item.description}</small></button>)}
      <button type="button" role="tab" aria-selected={group === "official"} className={group === "official" ? "selected" : ""} onClick={() => toggleGroup("official")}><span>🥚</span><strong>주요 식품</strong><small>난류·우유·수산물</small></button>
    </div>}
    {!normalizedQuery && group === "official" && <div className="major-food-subgroups" role="tablist" aria-label="주요 식품 세부 분류">
      {MAJOR_FOOD_SUBGROUPS.map((item) => <button type="button" role="tab" aria-selected={majorSubgroup === item.id} className={majorSubgroup === item.id ? "selected" : ""} key={item.id} onClick={() => toggleMajorSubgroup(item.id)}><span>{item.icon}</span><strong>{item.label}</strong><small>{item.description}</small></button>)}
    </div>}
    <div className={`food-source-count ${!normalizedQuery && group === null ? "collapsed" : ""}`}>{loading
      ? "WHO/IUIS 식품 목록 불러오는 중…"
      : normalizedQuery
        ? `검색 결과 ${visibleSources.length + visibleOfficialOptions.length}개`
        : group === null
          ? "분류를 누르면 식품 목록이 열려요. 같은 분류를 다시 누르면 닫혀요."
          : group === "official"
            ? majorSubgroup === null
              ? "주요 식품을 한 단계 더 골라주세요. 실제 재료명으로 보여드려요."
              : `${MAJOR_FOOD_SUBGROUPS.find((item) => item.id === majorSubgroup)?.label} ${visibleSources.length + visibleOfficialOptions.length}개`
            : `${FOOD_ALLERGEN_GROUPS.find((item) => item.id === group)?.label} ${visibleSources.length}개`}</div>
    {visibleSources.length > 0 && <div className="food-source-grid">{visibleSources.map((source) => {
      const selected = (profile.foodAllergens ?? []).includes(source.id);
      return <article className={selected ? "selected" : ""} key={source.id}>
        <button type="button" className="food-source-main" aria-pressed={selected} onClick={() => toggleSource(source)}><span>{source.icon}</span><strong>{source.labelKo}</strong><small>{source.labelEn}</small><i>{source.officialAllergen ? "공식 19종" : "WHO 확장"}</i></button>
      </article>;
    })}</div>}
    {!loading && normalizedQuery && visibleSources.length + visibleOfficialOptions.length === 0 && <p className="food-source-empty">일치하는 식품이 없어요. 현재 카탈로그는 섭취 식품 {catalog?.sources ?? "-"}종을 연결했습니다.</p>}
    {visibleOfficialOptions.length > 0 && <section className="official-other-foods" aria-labelledby="official-food-title">
      <div className="official-food-heading"><div><strong id="official-food-title">공식 분류로 선택</strong><small>세부 재료를 특정하기 어렵다면 이 항목을 선택하세요.</small></div><span>식약처 공식</span></div>
      <div className="food-source-grid official-source-grid">{visibleOfficialOptions.map((option) => {
        const selected = profile.allergies.includes(option.id);
        return <article className={selected ? "selected" : ""} key={option.id}>
          <button type="button" className="food-source-main" aria-pressed={selected} onClick={() => toggleOfficial(option.id)}><span>{option.icon}</span><strong>{option.labelKo}</strong><small>{option.labelEn}</small><i>식품 선택</i></button>
        </article>;
      })}</div>
    </section>}
    <div className="food-catalog-note">사용자 제공 joint table {catalog?.sourceRows.toLocaleString("ko-KR") ?? "-"}행 → 실제 식품 {catalog?.sources ?? "-"}종 · 단백질 {catalog?.proteins ?? "-"}개 · 잣 포함</div>
  </fieldset>;
}
