import { NextResponse } from "next/server";
import { createQuestion, getQuestions } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const storeId = url.searchParams.get("storeId") ?? "seoul-table";
  const status = url.searchParams.get("status") as "pending" | "answered" | null;
  return NextResponse.json({ questions: await getQuestions(storeId, status ?? undefined) });
}

export async function POST(request: Request) {
  try {
    const { menuId } = (await request.json()) as { menuId?: string };
    if (!menuId) return NextResponse.json({ error: "menuId가 필요합니다." }, { status: 400 });
    return NextResponse.json({ question: await createQuestion(menuId) }, { status: 201 });
  } catch (error) {
    const status = error instanceof Error && error.message === "MENU_NOT_FOUND" ? 404 : 500;
    return NextResponse.json({ error: "질문을 만들 수 없습니다." }, { status });
  }
}
