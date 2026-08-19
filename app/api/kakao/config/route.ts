import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  const javascriptKey = process.env.KAKAO_JAVASCRIPT_KEY?.trim();
  return NextResponse.json({ configured: Boolean(javascriptKey), javascriptKey: javascriptKey || undefined });
}
