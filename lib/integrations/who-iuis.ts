import { parse } from "csv-parse/sync";
import { IUIS_FALLBACK, IUIS_MATCH_RULES } from "@/data/who-iuis";
import detailedCatalogJson from "@/data/generated/who-iuis-detailed.json";
import type { Allergen, DataSourceStatus, IuisProteinDetail } from "@/lib/types";
import { dataMode, withTimeout, type DataModeOverride } from "@/lib/integrations/common";

const DEFAULT_CSV_URL = "https://allergen.org/csv.php?table=allergen";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FAILURE_TTL_MS = 15 * 60 * 1000;

interface IuisCsvRow {
  Species?: string;
  Common?: string;
  AllergenID?: string;
  Name?: string;
  BioNames?: string;
  MolecularMass?: string;
  Allergenicity?: string;
  AllergenicityRef?: string;
  Exposure?: string;
  DateUpdated?: string;
}

interface DetailedCatalog {
  meta: {
    schemaVersion: number;
    source: string;
    sourceFile: string;
    importedAt: string;
    sourceRows: number;
    matchedRows: number;
    proteins: number;
    isoallergens: number;
  };
  categories: { allergen: Allergen; code: number; proteins: IuisProteinDetail[] }[];
}

interface CatalogCache {
  rows: IuisCsvRow[];
  fetchedAt: number;
  error?: string;
}

export interface IuisLookup {
  details: Partial<Record<Allergen, IuisProteinDetail[]>>;
  status: DataSourceStatus;
}

let catalogCache: CatalogCache | undefined;
const detailedCatalog = detailedCatalogJson as DetailedCatalog;
export const IUIS_DETAILED_CATALOG_META = detailedCatalog.meta;

function references(value?: string): string[] | undefined {
  const result = [...new Set((value ?? "").split(/[,;\s]+/).map((item) => item.trim()).filter((item) => /^\d+$/.test(item)))];
  return result.length ? result : undefined;
}

function exposure(value?: string): IuisProteinDetail["exposure"] {
  return ({ "1": "food", "2": "airway", "3": "contact", "4": "injection" } as const)[value ?? ""] ?? "unknown";
}

function detailedCatalogFor(allergen: Allergen): IuisProteinDetail[] {
  return detailedCatalog.categories.find((category) => category.allergen === allergen)?.proteins ?? [];
}

function fallbackCount(): number {
  return detailedCatalog.meta.proteins || Object.values(IUIS_FALLBACK).reduce((count, rows) => count + (rows?.length ?? 0), 0);
}

function mode(override?: DataModeOverride): "snapshot" | "live" | "hybrid" {
  if (dataMode(override) === "fixture") return "snapshot";
  if (override === "live") return "live";
  const configured = process.env.WHO_IUIS_MODE?.trim().toLowerCase();
  return configured === "snapshot" || configured === "live" ? configured : "hybrid";
}

function matches(allergen: Allergen, name: string): boolean {
  const rule = IUIS_MATCH_RULES[allergen];
  if (!rule) return false;
  return Boolean(rule.names?.includes(name) || rule.prefixes?.some((prefix) => name.startsWith(`${prefix} `)));
}

function toDetail(row: IuisCsvRow): IuisProteinDetail | undefined {
  const name = row.Name?.trim();
  const biochemicalName = row.BioNames?.trim();
  const sourceSpecies = row.Species?.trim();
  if (!name || !biochemicalName || !sourceSpecies || biochemicalName.toLowerCase().startsWith("renamed to ")) return undefined;
  const allergenId = row.AllergenID?.trim();
  return {
    allergenId,
    name,
    biochemicalName,
    molecularMass: row.MolecularMass?.trim() || undefined,
    sourceSpecies,
    commonName: row.Common?.trim() || undefined,
    exposure: exposure(row.Exposure),
    allergenicity: row.Allergenicity?.replace(/\s+/g, " ").trim() || undefined,
    allergenicityReferences: references(row.AllergenicityRef),
    officialUrl: allergenId ? `https://allergen.org/viewallergen.php?aid=${encodeURIComponent(allergenId)}` : "https://allergen.org/search.php",
    updatedAt: row.DateUpdated?.trim().slice(0, 10) || undefined,
  };
}

function parseCatalog(csv: string): IuisCsvRow[] {
  if (!csv.trimStart().startsWith("TaxSource,")) throw new Error("공식 CSV가 아닌 응답을 받았습니다.");
  const rows = parse(csv, { columns: true, skip_empty_lines: true, bom: true, relax_column_count: true }) as IuisCsvRow[];
  if (rows.length === 0 || !rows.some((row) => row.Name && row.AllergenID)) throw new Error("WHO/IUIS CSV 항목이 비어 있습니다.");
  return rows;
}

async function downloadCatalog(): Promise<IuisCsvRow[]> {
  const response = await fetch(process.env.WHO_IUIS_CSV_URL?.trim() || DEFAULT_CSV_URL, {
    signal: withTimeout(12000),
    cache: "no-store",
    headers: { Accept: "text/csv, application/vnd.ms-excel;q=0.9", "User-Agent": "EatSafe-Korea/0.1 (+https://allergen.org)" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return parseCatalog(await response.text());
}

async function loadCatalog(currentMode: "snapshot" | "live" | "hybrid"): Promise<CatalogCache> {
  if (currentMode === "snapshot") return { rows: [], fetchedAt: Date.now() };
  const now = Date.now();
  const ttl = catalogCache?.error ? FAILURE_TTL_MS : CACHE_TTL_MS;
  if (catalogCache && now - catalogCache.fetchedAt < ttl) return catalogCache;
  try {
    catalogCache = { rows: await downloadCatalog(), fetchedAt: now };
  } catch (error) {
    catalogCache = { rows: [], fetchedAt: now, error: error instanceof Error ? error.message : "다운로드 실패" };
    if (currentMode === "live") throw error;
  }
  return catalogCache;
}

function fallbackDetails(allergens: Allergen[]): Partial<Record<Allergen, IuisProteinDetail[]>> {
  return Object.fromEntries(allergens.flatMap((allergen) => {
    const details = detailedCatalogFor(allergen);
    if (details.length) return [[allergen, details]];
    return IUIS_FALLBACK[allergen]?.length ? [[allergen, IUIS_FALLBACK[allergen]]] : [];
  }));
}

function mergeWithDetailedCatalog(allergen: Allergen, liveDetails: IuisProteinDetail[]): IuisProteinDetail[] {
  const merged = new Map<string, IuisProteinDetail>();
  for (const detail of detailedCatalogFor(allergen)) merged.set(detail.name, detail);
  for (const detail of liveDetails) {
    const detailed = merged.get(detail.name);
    merged.set(detail.name, detailed ? { ...detailed, ...detail, isoallergens: detailed.isoallergens } : detail);
  }
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

export async function lookupIuisDetails(allergens: Allergen[], modeOverride?: DataModeOverride): Promise<IuisLookup> {
  const checkedAt = new Date().toISOString();
  const unique = [...new Set(allergens)];
  try {
    const catalog = await loadCatalog(mode(modeOverride));
    if (catalog.rows.length === 0) {
      const details = fallbackDetails(unique);
      return {
        details,
        status: {
          id: "who-iuis", name: "WHO/IUIS 표준명", configured: true, reachable: !catalog.error, healthy: !catalog.error,
          mode: "built-in", message: catalog.error ? `공식 CSV 동기화 실패 · 내장 snapshot 사용: ${catalog.error}` : "내장 공식 항목 snapshot",
          recordCount: fallbackCount(), checkedAt,
        },
      };
    }

    const details: Partial<Record<Allergen, IuisProteinDetail[]>> = {};
    for (const allergen of unique) {
      const found = catalog.rows.filter((row) => row.Name && matches(allergen, row.Name)).map(toDetail).filter((item): item is IuisProteinDetail => Boolean(item));
      const merged = mergeWithDetailedCatalog(allergen, found);
      if (merged.length) details[allergen] = merged;
    }
    return {
      details,
      status: {
        id: "who-iuis", name: "WHO/IUIS 표준명", configured: true, reachable: true, healthy: true,
        mode: "live", message: `공식 allergen CSV 동기화 · joint table 아이소알레르겐 ${detailedCatalog.meta.isoallergens}개`, recordCount: catalog.rows.length, checkedAt,
      },
    };
  } catch (error) {
    return {
      details: fallbackDetails(unique),
      status: {
        id: "who-iuis", name: "WHO/IUIS 표준명", configured: true, reachable: false, healthy: false,
        mode: "built-in", message: `동기화 실패: ${error instanceof Error ? error.message : "unknown"}`, recordCount: fallbackCount(), checkedAt,
      },
    };
  }
}

export async function checkIuisConnection(): Promise<DataSourceStatus> {
  return (await lookupIuisDetails([])).status;
}
