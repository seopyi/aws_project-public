import fs from "node:fs";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { FOOD_ALLERGEN_SOURCE_DEFINITIONS } from "@/data/food-allergen-source-definitions";
import type { FoodAllergenCatalog, IuisIsoallergenDetail, IuisProteinDetail } from "@/lib/types";

type Row = Record<string, string | undefined>;
const sourcePath = process.argv[2];
if (!sourcePath) throw new Error("사용법: npm run data:food-sources -- <jointtable.csv>");

const clean = (value?: string) => value?.replace(/\s+/g, " ").trim() || undefined;
const references = (value?: string) => {
  const values = [...new Set((value ?? "").split(/[,;\s]+/).filter((item) => /^\d+$/.test(item)))];
  return values.length ? values : undefined;
};
const isoallergen = (row: Row): IuisIsoallergenDetail | undefined => {
  const name = clean(row.IsoName);
  if (!name) return undefined;
  return {
    id: clean(row.IsoAllergenID), name,
    oldNames: clean(row.IsoOldNames)?.split(/[,;]/).map((item) => item.trim()).filter(Boolean),
    allergenicity: clean(row.IsoAllergenicity), allergenicityReferences: references(row.IsoAllergenicityRef),
    nucleotideAccession: clean(row.AccNucleotide), proteinAccession: clean(row.AccProtein),
    uniprotAccession: clean(row.AccUniProt), pdbAccession: clean(row.AccPDB),
    updatedAt: clean(row.IsoDateUpdated)?.slice(0, 10),
  };
};

const csv = fs.readFileSync(path.resolve(sourcePath), "utf8");
if (!csv.trimStart().startsWith("TaxSource,")) throw new Error("WHO/IUIS joint table 형식이 아닙니다.");
const rows = parse(csv, { columns: true, skip_empty_lines: true, bom: true, relax_column_count: true }) as Row[];
const foodRows = rows.filter((row) => row.Exposure === "1");

const sources = FOOD_ALLERGEN_SOURCE_DEFINITIONS.map((definition) => {
  const sourceRows = foodRows.filter((row) => definition.commonNames.includes(clean(row.Common) ?? "")
    && (!definition.iuisNames || definition.iuisNames.includes(clean(row.Name) ?? "")));
  const proteins = new Map<string, IuisProteinDetail>();
  for (const row of sourceRows) {
    const name = clean(row.Name);
    const sourceSpecies = clean(row.Species);
    const biochemicalName = clean(row.BioNames) ?? "Biochemical name not listed";
    if (!name || !sourceSpecies || biochemicalName.toLowerCase().startsWith("renamed to ")) continue;
    let protein = proteins.get(name);
    if (!protein) {
      const allergenId = clean(row.AllergenID);
      protein = {
        allergenId, name, biochemicalName, molecularMass: clean(row.MolecularMass), sourceSpecies,
        commonName: clean(row.Common), exposure: "food", allergenicity: clean(row.Allergenicity),
        allergenicityReferences: references(row.AllergenicityRef), isoallergens: [],
        officialUrl: allergenId ? `https://allergen.org/viewallergen.php?aid=${encodeURIComponent(allergenId)}` : "https://allergen.org/search.php",
        updatedAt: clean(row.DateUpdated)?.slice(0, 10),
      };
      proteins.set(name, protein);
    }
    const iso = isoallergen(row);
    if (iso && !protein.isoallergens?.some((item) => item.name === iso.name)) protein.isoallergens?.push(iso);
  }
  const { iuisNames: _iuisNames, ...publicDefinition } = definition;
  return {
    ...publicDefinition,
    proteins: [...proteins.values()].map((protein) => ({
      ...protein,
      isoallergens: protein.isoallergens?.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })),
    })).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })),
  };
});

const output: FoodAllergenCatalog = {
  meta: {
    schemaVersion: 1, source: "WHO/IUIS Allergen Nomenclature joint table", sourceFile: path.basename(sourcePath),
    importedAt: new Date().toISOString(), sourceRows: rows.length, foodExposureRows: foodRows.length,
    sources: sources.length, proteins: sources.reduce((sum, source) => sum + source.proteins.length, 0),
    isoallergens: sources.reduce((sum, source) => sum + source.proteins.reduce((count, protein) => count + (protein.isoallergens?.length ?? 0), 0), 0),
  },
  sources,
};

const outputPath = path.resolve("data/generated/who-iuis-food-sources.json");
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(`WHO/IUIS 식품 원천 카탈로그 생성: ${output.meta.sources} foods, ${output.meta.proteins} proteins, ${output.meta.isoallergens} isoallergens`);
