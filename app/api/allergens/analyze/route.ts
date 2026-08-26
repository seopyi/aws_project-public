import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { analyzeAllergens } from "@/lib/allergen-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleRoute(async () => {
    const body = (await request.json()) as { dishName?: string; ingredients?: string[]; dataMode?: string };
    const dishName = body.dishName?.trim();
    if (!dishName || dishName.length > 100) throw apiError("ALLERGEN_DISH_NAME_REQUIRED", 400);
    if (body.dataMode !== undefined && body.dataMode !== "fixture" && body.dataMode !== "live") {
      throw apiError("ALLERGEN_DATA_MODE_INVALID", 400);
    }
    const ingredients = Array.isArray(body.ingredients)
      ? body.ingredients.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, 30)
      : [];
    const dataMode = body.dataMode === "fixture" || body.dataMode === "live" ? body.dataMode : undefined;
    return { analysis: await analyzeAllergens(dishName, ingredients, dataMode) };
  }, { fallback: "ALLERGEN_ANALYSIS_FAILED" });
}
