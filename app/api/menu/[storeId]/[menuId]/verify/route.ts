import { NextResponse } from "next/server";
import { verifyMenu } from "@/lib/store";

export async function POST(_request: Request, context: { params: Promise<{ menuId: string }> }) {
  try {
    const { menuId } = await context.params;
    return NextResponse.json({ menu: await verifyMenu(menuId) });
  } catch {
    return NextResponse.json({ error: "메뉴를 찾을 수 없습니다." }, { status: 404 });
  }
}
