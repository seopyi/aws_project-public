import { NextResponse } from "next/server";
import { analyzeMenu } from "@/lib/scan";
import { saveScannedMenus } from "@/lib/store";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const requestedMode = form.get("mode");
    if (requestedMode !== "fixture" && requestedMode !== "live") {
      return NextResponse.json({ error: "mode는 fixture 또는 live여야 합니다." }, { status: 400 });
    }
    const value = form.get("image");
    const file = value instanceof File ? value : undefined;
    if (requestedMode === "live" && (!file || file.size === 0)) {
      return NextResponse.json({ error: "실사용 데모에는 메뉴판 이미지가 필요합니다." }, { status: 400 });
    }
    if (file && file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "이미지는 10MB 이하여야 합니다." }, { status: 413 });
    }
    const result = await analyzeMenu(file, requestedMode);
    if (result.mode === "live") await saveScannedMenus(result.menus);
    return NextResponse.json({ ...result, storeId: "seoul-table" });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "메뉴 분석에 실패했습니다." }, { status: 500 });
  }
}
