import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { judgeMenus } from "@/lib/judge";
import { parseJudgeRequest } from "@/lib/judge-request";

export async function POST(request: Request) {
  return handleRoute(async () => {
    const parsed = parseJudgeRequest(await request.json());
    if (!parsed.ok) throw apiError(parsed.error, 400);
    return { menus: judgeMenus(parsed.value.menus, parsed.value.profile) };
  }, { fallback: "REQUEST_BODY_INVALID", fallbackStatus: 400 });
}
