import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { answerQuestion } from "@/lib/store";

export async function POST(request: Request, context: { params: Promise<{ questionId: string }> }) {
  return handleRoute(async () => {
    const { questionId } = await context.params;
    const { answer } = (await request.json()) as { answer?: boolean };
    if (typeof answer !== "boolean") throw apiError("ANSWER_BOOLEAN_REQUIRED", 400);
    return { question: await answerQuestion(questionId, answer) };
  }, { fallback: "ANSWER_SAVE_FAILED", statusByCode: { QUESTION_NOT_FOUND: 404 } });
}
