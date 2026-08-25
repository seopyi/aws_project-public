import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { analyzeMenu } from "@/lib/scan";
import { evaluateOcrCases, type OcrEvaluationCase, type OcrExpectedMenu } from "@/lib/ocr-evaluation";
import type { ScanRestaurantHints } from "@/lib/types";

interface ManifestCase {
  id: string;
  imagePath: string;
  expectedMenus: OcrExpectedMenu[];
  expectedRestaurantHints?: ScanRestaurantHints;
}

interface Manifest {
  cases: ManifestCase[];
}

function contentType(path: string): string {
  const extension = extname(path).toLowerCase();
  if (extension === ".png") return "image/png";
  if (extension === ".webp") return "image/webp";
  if (extension === ".gif") return "image/gif";
  return "image/jpeg";
}

function validManifest(value: unknown): value is Manifest {
  if (!value || typeof value !== "object" || !Array.isArray((value as Manifest).cases)) return false;
  return (value as Manifest).cases.every((item) => item
    && typeof item.id === "string"
    && typeof item.imagePath === "string"
    && Array.isArray(item.expectedMenus)
    && item.expectedMenus.every((menu) => typeof menu.name === "string" && (menu.price === undefined || Number.isInteger(menu.price))));
}

async function main(): Promise<void> {
  const manifestArgument = process.argv[2];
  if (!manifestArgument) throw new Error("사용법: npm run eval:ocr -- <manifest.json>");
  const manifestPath = resolve(manifestArgument);
  const manifestValue: unknown = JSON.parse(await readFile(manifestPath, "utf8"));
  if (!validManifest(manifestValue) || manifestValue.cases.length === 0) throw new Error("OCR 평가 manifest 형식이 올바르지 않거나 평가 사례가 없습니다.");

  const evaluated: OcrEvaluationCase[] = [];
  for (const item of manifestValue.cases) {
    const imagePath = resolve(manifestPath, "..", item.imagePath);
    const bytes = await readFile(imagePath);
    const file = new File([bytes], imagePath, { type: contentType(imagePath) });
    const startedAt = performance.now();
    const result = await analyzeMenu(file, "live");
    evaluated.push({
      id: item.id,
      expectedMenus: item.expectedMenus,
      predictedMenus: result.menus.map((menu) => ({ name: menu.name, price: menu.price })),
      ...(item.expectedRestaurantHints ? { expectedRestaurantHints: item.expectedRestaurantHints } : {}),
      ...(result.restaurantHints ? { predictedRestaurantHints: result.restaurantHints } : {}),
      latencyMs: Math.round(performance.now() - startedAt),
    });
  }

  process.stdout.write(`${JSON.stringify(evaluateOcrCases(evaluated), null, 2)}\n`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
