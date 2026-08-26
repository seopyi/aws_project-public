"use client";

import { Dispatch, SetStateAction, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { FOOD_ALLERGEN_GROUPS, MAJOR_FOOD_SUBGROUPS, MAJOR_FOOD_SUBGROUP_BY_ALLERGEN } from "@/data/food-allergen-source-definitions";
import { ALLERGEN_TAXONOMY } from "@/data/allergens";
import type { Allergen, FoodAllergenGroupId, MajorFoodSubgroupId, Profile } from "@/lib/types";

interface Props {
  profile: Profile;
  setProfile: Dispatch<SetStateAction<Profile>>;
}

type PickerGroup = FoodAllergenGroupId | "official";
type FoodAllergenOption = {
  id: string;
  group: FoodAllergenGroupId;
  subgroup?: MajorFoodSubgroupId;
  labelKo: string;
  labelEn: string;
  icon: string;
  aliasesKo: string[];
  commonNames: string[];
  officialAllergen?: Allergen;
};
type FoodCatalogSummary = { sourceRows: number; sources: number };

export function FoodAllergenPicker({ profile, setProfile }: Props) {
  const { t } = useI18n();
  const [sources, setSources] = useState<FoodAllergenOption[]>([]);
  const [catalog, setCatalog] = useState<FoodCatalogSummary | null>(null);
  const [group, setGroup] = useState<PickerGroup | null>(null);
  const [majorSubgroup, setMajorSubgroup] = useState<MajorFoodSubgroupId | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const groupTabs = useRef<HTMLDivElement>(null);

  function scrollGroups(direction: -1 | 1) {
    groupTabs.current?.scrollBy({ left: direction * 236, behavior: "smooth" });
  }

  useEffect(() => {
    let active = true;
    fetch("/api/allergens/food-sources", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(t("nearby.fetchFailed"));
        return response.json() as Promise<{ sources: FoodAllergenOption[]; catalog: FoodCatalogSummary }>;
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
    return [source.labelKo, source.labelEn, ...source.aliasesKo, ...source.commonNames]
      .some((value) => value.toLowerCase().replace(/\s+/g, "").includes(normalizedQuery));
  });
  const selectedSources = (profile.foodAllergens ?? []).map((id) => sourceById.get(id)).filter((source): source is FoodAllergenOption => Boolean(source));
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

  function toggleSource(source: FoodAllergenOption) {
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
      };
    });
  }

  function toggleOfficial(allergen: Profile["allergies"][number]) {
    setProfile((current) => ({
      ...current,
      allergies: current.allergies.includes(allergen) ? current.allergies.filter((id) => id !== allergen) : [...current.allergies, allergen],
    }));
  }

  function clearSelectedAllergens() {
    setProfile((current) => ({ ...current, allergies: [], foodAllergens: [] }));
  }

  function renderPickerResults() {
    return <>
      <div className={`food-source-count ${!normalizedQuery && group === null ? "collapsed" : ""}`}>{loading
        ? t("allergen.loading")
        : normalizedQuery
          ? t("allergen.results", { count: visibleSources.length + visibleOfficialOptions.length })
          : group === null
            ? t("allergen.chooseGroup")
            : group === "official"
              ? majorSubgroup === null
                ? t("allergen.chooseSubgroup")
                : `${MAJOR_FOOD_SUBGROUPS.find((item) => item.id === majorSubgroup)?.label} · ${t("common.items", { count: visibleSources.length + visibleOfficialOptions.length })}`
              : `${FOOD_ALLERGEN_GROUPS.find((item) => item.id === group)?.label} · ${t("common.items", { count: visibleSources.length })}`}</div>
      {visibleSources.length > 0 && <div className="food-source-grid">{visibleSources.map((source) => {
        const selected = (profile.foodAllergens ?? []).includes(source.id);
        return <article className={selected ? "selected" : ""} key={source.id}>
          <button type="button" className="food-source-main" aria-pressed={selected} onClick={() => toggleSource(source)}><span>{source.icon}</span><strong>{source.labelKo}</strong><small>{source.labelEn}</small><i>{t(source.officialAllergen ? "allergen.officialClass" : "allergen.detailFood")}</i></button>
        </article>;
      })}</div>}
      {!loading && normalizedQuery && visibleSources.length + visibleOfficialOptions.length === 0 && <p className="food-source-empty">{t("allergen.empty", { count: catalog?.sources ?? "-" })}</p>}
      {visibleOfficialOptions.length > 0 && <section className="official-other-foods" aria-labelledby="official-food-title">
        <div className="official-food-heading"><div><strong id="official-food-title">{t("allergen.officialTitle")}</strong><small>{t("allergen.officialHelp")}</small></div><span>{t("allergen.mfds")}</span></div>
        <div className="food-source-grid official-source-grid">{visibleOfficialOptions.map((option) => {
          const selected = profile.allergies.includes(option.id);
          return <article className={selected ? "selected" : ""} key={option.id}>
            <button type="button" className="food-source-main" aria-pressed={selected} onClick={() => toggleOfficial(option.id)}><span>{option.icon}</span><strong>{option.labelKo}</strong><small>{option.labelEn}</small><i>{t("allergen.foodChoice")}</i></button>
          </article>;
        })}</div>
      </section>}
    </>;
  }

  const pickerGroups: Array<{ id: PickerGroup; label: string; icon: string; description: string }> = [
    ...FOOD_ALLERGEN_GROUPS,
    { id: "official", label: t("allergen.major.title"), icon: "🥚", description: t("allergen.major.body") },
  ];

  return <fieldset className="allergen-fieldset food-source-fieldset">
    <legend>{t("allergen.title")} <small>{t("allergen.subtitle")}</small></legend>
    <p className="field-help"><b>{t("allergen.helpStrong")}</b> {t("allergen.help")}</p>
    {(selectedSources.length > 0 || selectedOfficialOthers.length > 0) && <div className="selected-food-summary"><div className="selected-food-summary-head"><small>{t("allergen.selected", { count: selectedSources.length + selectedOfficialOthers.length })}</small><button type="button" className="clear-selected-allergens" onClick={clearSelectedAllergens}>{t("allergen.clearAll")}</button></div><div>{selectedSources.map((source) => <button type="button" key={source.id} onClick={() => toggleSource(source)}>{source.icon} {source.labelKo}<span>×</span></button>)}{selectedOfficialOthers.map((option) => <button type="button" key={option.id} onClick={() => toggleOfficial(option.id)}>{option.icon} {option.labelKo}<span>×</span></button>)}</div></div>}
    <label className="food-source-search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("allergen.searchPlaceholder")} aria-label={t("allergen.searchAria")}/>{query && <button type="button" onClick={() => setQuery("")}>×</button>}</label>
    {!normalizedQuery && <div className="food-group-accordion" aria-label={t("allergen.groupsAria")}>
      <p className="food-group-scroll-hint"><span aria-hidden="true">↔</span>{t("allergen.scrollHint")}</p>
      <div className="food-group-strip">
        <div
          className="food-group-tabs"
          ref={groupTabs}
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") { event.preventDefault(); scrollGroups(-1); }
            if (event.key === "ArrowRight") { event.preventDefault(); scrollGroups(1); }
          }}
          onWheel={(event) => {
            if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
            event.currentTarget.scrollLeft += event.deltaY;
          }}
        >
          {pickerGroups.map((item) => <button type="button" aria-expanded={group === item.id} aria-controls={`food-group-panel-${item.id}`} className={group === item.id ? "selected" : ""} key={item.id} onClick={() => toggleGroup(item.id)}><span>{item.icon}</span><strong>{item.label}</strong><small>{item.description}</small><b className="group-expand-indicator" aria-hidden="true">{group === item.id ? "⌃" : "⌄"}</b></button>)}
        </div>
        <button className="food-group-next" type="button" aria-label={t("allergen.scrollHint")} onClick={() => scrollGroups(1)}>›</button>
      </div>
      {group && <section className="food-group-inline-panel" id={`food-group-panel-${group}`}>
        {group === "official" && <div className="major-food-subgroups" role="tablist" aria-label={t("allergen.majorGroupsAria")}>
          {MAJOR_FOOD_SUBGROUPS.map((item) => <button type="button" role="tab" aria-selected={majorSubgroup === item.id} className={majorSubgroup === item.id ? "selected" : ""} key={item.id} onClick={() => toggleMajorSubgroup(item.id)}><span>{item.icon}</span><strong>{item.label}</strong><small>{item.description}</small></button>)}
        </div>}
        {renderPickerResults()}
      </section>}
    </div>}
    {(normalizedQuery || group === null) && renderPickerResults()}
  </fieldset>;
}
