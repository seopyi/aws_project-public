import { NextResponse } from "next/server";
import { analyzeAllergens } from "@/lib/allergen-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { dishName?: string; ingredients?: string[]; dataMode?: string };
    const dishName = body.dishName?.trim();
    if (!dishName || dishName.length > 100) return NextResponse.json({ error: "유효한 dishName이 필요합니다." }, { status: 400 });
    if (body.dataMode !== undefined && body.dataMode !== "fixture" && body.dataMode !== "live") {
      return NextResponse.json({ error: "dataMode는 fixture 또는 live여야 합니다." }, { status: 400 });
    }
    const ingredients = Array.isArray(body.ingredients) ? body.ingredients.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, 30) : [];
    const dataMode = body.dataMode === "fixture" || body.dataMode === "live" ? body.dataMode : undefined;
    return NextResponse.json({ analysis: await analyzeAllergens(dishName, ingredients, dataMode) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "알레르겐 분석에 실패했습니다." }, { status: 500 });
  }
}
