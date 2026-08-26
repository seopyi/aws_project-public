import { NextResponse } from "next/server";
import { STORE } from "@/data/seed";
import { apiError } from "@/lib/api-error";
import { handleRoute } from "@/lib/api-response";
import { getMenus } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ storeId: string }> }) {
  return handleRoute(async () => {
    const { storeId } = await context.params;
    const menus = await getMenus(storeId);
    if (menus.length === 0) throw apiError("STORE_NOT_FOUND", 404);
    return NextResponse.json({ store: STORE, menus });
  }, { fallback: "UNKNOWN" });
}
