import { NextResponse } from "next/server";
import { judgeMenus } from "@/lib/judge";
import type { MenuItem, Profile } from "@/lib/types";

export async function POST(request: Request) {
  const body = (await request.json()) as { menus?: MenuItem[]; profile?: Profile };
  if (!body.profile || !Array.isArray(body.menus)) {
    return NextResponse.json({ error: "메뉴와 프로필이 필요합니다." }, { status: 400 });
  }
  return NextResponse.json({ menus: judgeMenus(body.menus, body.profile) });
}
