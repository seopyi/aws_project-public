import fs from "node:fs";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { ALLERGEN_TAXONOMY } from "@/data/allergens";
import { IUIS_MATCH_RULES } from "@/data/who-iuis";
import type { Allergen, IuisIsoallergenDetail, IuisProteinDetail } from "@/lib/types";

interface JointTableRow {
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
  IsoAllergenID?: string;
  IsoName?: string;
  IsoOldNames?: string;
  AccNucleotide?: string;
  AccProtein?: string;
  AccUniProt?: string;
  AccPDB?: string;
  IsoAllergenicity?: string;
  IsoAllergenicityRef?: string;
  IsoDateUpdated?: string;
}

interface GeneratedProtein extends IuisProteinDetail {
  allergen: Allergen;
}

const sourcePath = process.argv[2];
if (!sourcePath) throw new Error("사용법: npm run data:who-iuis -- <jointtable.csv>");

function clean(value?: string): string | undefined {
  const result = value?.replace(/\s+/g, " ").trim();
  return result || undefined;
}

function references(value?: string): string[] | undefined {
  const result = [...new Set((value ?? "").split(/[,;\s]+/).map((item) => item.trim()).filter((item) => /^\d+$/.test(item)))];
  return result.length ? result : undefined;
}

function exposure(value?: string): IuisProteinDetail["exposure"] {
  return ({ "1": "food", "2": "airway", "3": "contact", "4": "injection" } as const)[value ?? ""] ?? "unknown";
}

function matches(allergen: Allergen, name: string): boolean {
  const rule = IUIS_MATCH_RULES[allergen];
  return Boolean(rule?.names?.includes(name) || rule?.prefixes?.some((prefix) => name.startsWith(`${prefix} `)));
}

function isoallergen(row: JointTableRow): IuisIsoallergenDetail | undefined {
  const name = clean(row.IsoName);
  if (!name) return undefined;
  return {
    id: clean(row.IsoAllergenID),
    name,
    oldNames: clean(row.IsoOldNames)?.split(/[,;]/).map((item) => item.trim()).filter(Boolean),
    allergenicity: clean(row.IsoAllergenicity),
    allergenicityReferences: references(row.IsoAllergenicityRef),
    nucleotideAccession: clean(row.AccNucleotide),
    proteinAccession: clean(row.AccProtein),
    uniprotAccession: clean(row.AccUniProt),
    pdbAccession: clean(row.AccPDB),
    updatedAt: clean(row.IsoDateUpdated)?.slice(0, 10),
  };
}

const csv = fs.readFileSync(path.resolve(sourcePath), "utf8");
if (!csv.trimStart().startsWith("TaxSource,")) throw new Error("WHO/IUIS joint table 형식이 아닙니다.");
const rows = parse(csv, { columns: true, skip_empty_lines: true, bom: true, relax_column_count: true }) as JointTableRow[];
const proteins = new Map<string, GeneratedProtein>();
let matchedRows = 0;

for (const row of rows) {
  const name = clean(row.Name);
  const biochemicalName = clean(row.BioNames) ?? "Biochemical name not listed";
  const sourceSpecies = clean(row.Species);
  if (!name || !sourceSpecies || biochemicalName.toLowerCase().startsWith("renamed to ")) continue;
  const taxon = ALLERGEN_TAXONOMY.find((item) => matches(item.id, name));
  if (!taxon) continue;
  matchedRows += 1;
  const key = `${taxon.id}:${name}`;
  let protein = proteins.get(key);
  if (!protein) {
    const allergenId = clean(row.AllergenID);
    protein = {
      allergen: taxon.id,
      allergenId,
      name,
      biochemicalName,
      molecularMass: clean(row.MolecularMass),
      sourceSpecies,
      commonName: clean(row.Common),
      exposure: exposure(row.Exposure),
      allergenicity: clean(row.Allergenicity),
      allergenicityReferences: references(row.AllergenicityRef),
      isoallergens: [],
      officialUrl: allergenId ? `https://allergen.org/viewallergen.php?aid=${encodeURIComponent(allergenId)}` : "https://allergen.org/search.php",
      updatedAt: clean(row.DateUpdated)?.slice(0, 10),
    };
    proteins.set(key, protein);
  }
  const iso = isoallergen(row);
  if (iso && !protein.isoallergens?.some((item) => item.name === iso.name)) protein.isoallergens?.push(iso);
}

const categories = ALLERGEN_TAXONOMY.map((taxon) => ({
  allergen: taxon.id,
  code: taxon.code,
  proteins: [...proteins.values()]
    .filter((item) => item.allergen === taxon.id)
    .map(({ allergen: _allergen, ...item }) => ({ ...item, isoallergens: item.isoallergens?.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })),
}));

const output = {
  meta: {
    schemaVersion: 1,
    source: "WHO/IUIS Allergen Nomenclature joint table",
    sourceFile: path.basename(sourcePath),
    importedAt: new Date().toISOString(),
    sourceRows: rows.length,
    matchedRows,
    proteins: proteins.size,
    isoallergens: [...proteins.values()].reduce((count, item) => count + (item.isoallergens?.length ?? 0), 0),
  },
  categories,
};

const outputPath = path.resolve("data/generated/who-iuis-detailed.json");
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(`WHO/IUIS 상세 카탈로그 생성: ${output.meta.proteins} proteins, ${output.meta.isoallergens} isoallergens`);
