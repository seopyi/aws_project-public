import { NextResponse } from "next/server";
import { getQuestion } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ questionId: string }> }) {
  const { questionId } = await context.params;
  const question = await getQuestion(questionId);
  if (!question) return NextResponse.json({ error: "질문을 찾을 수 없습니다." }, { status: 404 });
  return NextResponse.json({ question });
}
