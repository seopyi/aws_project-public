import { NextResponse } from "next/server";
import { ALLERGEN_TAXONOMY } from "@/data/allergens";
import { IUIS_DETAILED_CATALOG_META, lookupIuisDetails } from "@/lib/integrations/who-iuis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const lookup = await lookupIuisDetails(ALLERGEN_TAXONOMY.map((item) => item.id));
  return NextResponse.json({
    categories: ALLERGEN_TAXONOMY.map((item) => ({
      allergen: item.id,
      code: item.code,
      labelKo: item.labelKo,
      labelEn: item.labelEn,
      details: lookup.details[item.id] ?? [],
    })),
    source: lookup.status,
    catalog: IUIS_DETAILED_CATALOG_META,
  });
}
