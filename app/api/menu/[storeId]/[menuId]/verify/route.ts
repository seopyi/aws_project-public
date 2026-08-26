import { handleRoute } from "@/lib/api-response";
import { verifyMenu } from "@/lib/store";

export async function POST(_request: Request, context: { params: Promise<{ menuId: string }> }) {
  return handleRoute(async () => {
    const { menuId } = await context.params;
    return { menu: await verifyMenu(menuId) };
  }, { fallback: "UNKNOWN", statusByCode: { MENU_NOT_FOUND: 404 } });
}
