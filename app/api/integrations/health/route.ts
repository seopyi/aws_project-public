import { NextResponse } from "next/server";
import { ALLERGEN_TAXONOMY } from "@/data/allergens";
import { INGREDIENT_DB } from "@/data/ingredient-db";
import { checkC002Connection } from "@/lib/integrations/mfds-c002";
import { checkMenuGenConnection } from "@/lib/integrations/rda-menugen";
import { checkIuisConnection } from "@/lib/integrations/who-iuis";
import type { DataSourceStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const checkedAt = new Date().toISOString();
  const [menuGen, mfds, iuis] = await Promise.all([checkMenuGenConnection(), checkC002Connection(), checkIuisConnection()]);
  const builtIn: DataSourceStatus[] = [
    { id: "ingredient-db", name: "자체 Ingredient DB", configured: true, reachable: true, healthy: true, mode: "built-in", message: `${INGREDIENT_DB.length}개 항목`, recordCount: INGREDIENT_DB.length, checkedAt },
    { id: "taxonomy", name: "식약처 공식 19종", configured: true, reachable: true, healthy: true, mode: "built-in", message: `${ALLERGEN_TAXONOMY.length}개 분류`, recordCount: ALLERGEN_TAXONOMY.length, checkedAt },
  ];
  return NextResponse.json({
    sources: [menuGen, mfds, iuis, ...builtIn],
    allLiveHealthy: menuGen.mode === "live" && menuGen.healthy && mfds.mode === "live" && mfds.healthy,
    checkedAt,
  });
}
