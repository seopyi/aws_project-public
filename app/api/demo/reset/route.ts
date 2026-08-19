import { NextResponse } from "next/server";
import { resetDemo } from "@/lib/store";

export async function POST() {
  const state = await resetDemo();
  return NextResponse.json({ ok: true, menus: state.menus.length });
}
