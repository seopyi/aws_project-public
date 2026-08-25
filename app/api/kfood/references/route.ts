import { NextResponse } from "next/server";
import {
  getReferenceTranslationCounts,
  searchLocalizedMenuGenReferences,
} from "@/lib/db/reference-translation-repository";
import { DatabaseConfigError } from "@/lib/db/pool";
import { KFOOD_LOCALES, normalizeKFoodLocale } from "@/lib/kfood-catalog-core";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const locale = normalizeKFoodLocale(params.get("locale"));
  const rawLimit = Number(params.get("limit") ?? 20);
  const limit = Number.isFinite(rawLimit) ? rawLimit : 20;
  try {
    const [result, coverage] = await Promise.all([
      searchLocalizedMenuGenReferences({ query: params.get("query") ?? "", locale, limit }),
      getReferenceTranslationCounts(),
    ]);
    return NextResponse.json({
      locale,
      supportedLocales: KFOOD_LOCALES,
      total: result.total,
      items: result.items,
      coverage,
      safetyBoundary: "표준 음식·번역 참고 데이터이며 특정 식당의 실제 재료나 알레르기 안전을 보증하지 않습니다.",
    }, { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" } });
  } catch (error) {
    console.error("Reference translation query failed", error);
    return NextResponse.json({
      error: error instanceof DatabaseConfigError ? "DATABASE_NOT_CONFIGURED" : "DATABASE_UNAVAILABLE",
      message: "다국어 참고 데이터를 조회할 수 없습니다.",
    }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
