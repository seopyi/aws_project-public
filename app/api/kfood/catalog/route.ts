import { NextResponse } from "next/server";
import { getKFoodCatalogMeta, searchKFoodCatalogFromDatabase } from "@/lib/db/catalog-repository";
import { DatabaseConfigError } from "@/lib/db/pool";
import {
  KFOOD_LOCALES,
  normalizeKFoodLocale,
  type KFoodCatalogKind,
} from "@/lib/kfood-catalog-core";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const requestedKind = params.get("kind") ?? "official";
  if (requestedKind !== "official" && requestedKind !== "recipe") {
    return NextResponse.json({ error: "kind는 official 또는 recipe여야 합니다." }, { status: 400 });
  }
  const status = params.get("status") ?? "all";
  if (status !== "all" && status !== "official" && status !== "review-needed") {
    return NextResponse.json({ error: "status는 all, official, review-needed 중 하나여야 합니다." }, { status: 400 });
  }
  const rawLimit = Number(params.get("limit") ?? 20);
  const limit = Number.isFinite(rawLimit) ? rawLimit : 20;
  const locale = normalizeKFoodLocale(params.get("locale"));
  try {
    const [result, catalog] = await Promise.all([
      searchKFoodCatalogFromDatabase({
        kind: requestedKind as KFoodCatalogKind,
        locale,
        query: params.get("query") ?? "",
        status,
        limit,
      }),
      getKFoodCatalogMeta(),
    ]);

    return NextResponse.json({
      locale,
      supportedLocales: KFOOD_LOCALES,
      kind: requestedKind,
      total: result.total,
      items: result.items,
      catalog,
    }, { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" } });
  } catch (error) {
    console.error("K-food PostgreSQL catalog query failed", error);
    return NextResponse.json({
      error: error instanceof DatabaseConfigError ? "DATABASE_NOT_CONFIGURED" : "DATABASE_UNAVAILABLE",
      message: "다국어 음식 데이터베이스를 조회할 수 없습니다.",
    }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
