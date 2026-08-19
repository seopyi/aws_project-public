import { NextResponse } from "next/server";
import { answerQuestion } from "@/lib/store";

export async function POST(request: Request, context: { params: Promise<{ questionId: string }> }) {
  try {
    const { questionId } = await context.params;
    const { answer } = (await request.json()) as { answer?: boolean };
    if (typeof answer !== "boolean") return NextResponse.json({ error: "answer는 boolean이어야 합니다." }, { status: 400 });
    return NextResponse.json({ question: await answerQuestion(questionId, answer) });
  } catch (error) {
    const status = error instanceof Error && error.message.endsWith("NOT_FOUND") ? 404 : 500;
    return NextResponse.json({ error: "답변을 저장할 수 없습니다." }, { status });
  }
}
