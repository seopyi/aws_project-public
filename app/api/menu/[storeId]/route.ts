import { NextResponse } from "next/server";
import { STORE } from "@/data/seed";
import { getMenus } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await context.params;
  const menus = await getMenus(storeId);
  if (menus.length === 0) return NextResponse.json({ error: "매장을 찾을 수 없습니다." }, { status: 404 });
  return NextResponse.json({ store: STORE, menus });
}
