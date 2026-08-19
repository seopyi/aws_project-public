import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({ ok: true, service: "eatsafe-korea", time: new Date().toISOString() });
}
