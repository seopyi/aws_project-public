import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { judgeMenus } from "@/lib/judge";
import type { MenuItem, Profile } from "@/lib/types";

export async function POST(request: Request) {
  return handleRoute(async () => {
    const body = (await request.json()) as { menus?: MenuItem[]; profile?: Profile };
    if (!body.profile || !Array.isArray(body.menus)) throw apiError("JUDGE_INPUT_REQUIRED", 400);
    return { menus: judgeMenus(body.menus, body.profile) };
  }, { fallback: "REQUEST_BODY_INVALID", fallbackStatus: 400 });
}
