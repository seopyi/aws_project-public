import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { getQuestion } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ questionId: string }> }) {
  return handleRoute(async () => {
    const { questionId } = await context.params;
    const question = await getQuestion(questionId);
    if (!question) throw apiError("QUESTION_NOT_FOUND", 404);
    return { question };
  }, { fallback: "UNKNOWN" });
}
