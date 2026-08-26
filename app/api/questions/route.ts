import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { createQuestion, getQuestions } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const storeId = url.searchParams.get("storeId") ?? "seoul-table";
  const status = url.searchParams.get("status") as "pending" | "answered" | null;
  return NextResponse.json({ questions: await getQuestions(storeId, status ?? undefined) });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    const { menuId } = (await request.json()) as { menuId?: string };
    if (!menuId) throw apiError("MENU_ID_REQUIRED", 400);
    return NextResponse.json({ question: await createQuestion(menuId) }, { status: 201 });
  }, { fallback: "QUESTION_CREATE_FAILED", statusByCode: { MENU_NOT_FOUND: 404 } });
}
