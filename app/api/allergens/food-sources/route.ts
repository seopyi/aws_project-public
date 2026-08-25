import { NextResponse } from "next/server";
import { FOOD_ALLERGEN_CATALOG, FOOD_ALLERGEN_GROUPS } from "@/data/food-allergens";

export const dynamic = "force-static";

export function GET() {
  return NextResponse.json({
    groups: FOOD_ALLERGEN_GROUPS,
    sources: FOOD_ALLERGEN_CATALOG.sources.map(({ proteins: _proteins, ...source }) => source),
    catalog: {
      sourceRows: FOOD_ALLERGEN_CATALOG.meta.sourceRows,
      sources: FOOD_ALLERGEN_CATALOG.meta.sources,
    },
  });
}
