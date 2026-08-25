import { NextResponse } from "next/server";
import { getKFoodCatalogCounts } from "@/lib/db/catalog-repository";
import { getAllergenReferenceCounts } from "@/lib/db/allergen-reference-repository";
import { checkDatabaseConnection } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const [database, catalog, allergenReferences] = await Promise.all([
      checkDatabaseConnection(),
      getKFoodCatalogCounts(),
      getAllergenReferenceCounts(),
    ]);
    return NextResponse.json({
      ok: true,
      service: "eatsafe-korea",
      time: new Date().toISOString(),
      database: { ok: true, engine: "postgresql", ...database, catalog, allergenReferences },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("PostgreSQL health check failed", error);
    return NextResponse.json({
      ok: false,
      service: "eatsafe-korea",
      time: new Date().toISOString(),
      database: { ok: false, engine: "postgresql" },
    }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
