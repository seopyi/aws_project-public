import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { analyzeMenu } from "@/lib/scan";
import { saveLiveScan } from "@/lib/store";
import type { AppLanguage } from "@/lib/types";

export const runtime = "nodejs";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const APP_LANGUAGES = new Set<AppLanguage>(["ko", "en", "ja", "zh"]);

export async function POST(request: Request) {
  return handleRoute(async () => {
    const form = await request.formData();
    const value = form.get("image");
    const languageValue = form.get("language");
    const language = typeof languageValue === "string" && APP_LANGUAGES.has(languageValue as AppLanguage)
      ? languageValue as AppLanguage
      : "ko";
    const file = value instanceof File ? value : undefined;
    if (!file || file.size === 0) throw apiError("SCAN_IMAGE_REQUIRED", 400);
    if (file.size > MAX_IMAGE_BYTES) throw apiError("SCAN_IMAGE_TOO_LARGE", 413);

    const result = await analyzeMenu(file, "live", language);
    const observation = await saveLiveScan(result.menus, result.knowledgeRecords, result.restaurantHints);
    const { knowledgeRecords: _knowledgeRecords, restaurantHints: _restaurantHints, ...publicResult } = result;
    return NextResponse.json({
      ...publicResult,
      menus: observation?.menus ?? publicResult.menus,
      observationId: observation?.id,
      storeId: `scan:${observation.id}`,
    });
  }, { fallback: "SCAN_FAILED" });
}
