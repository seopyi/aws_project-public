import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { getMenus } from "@/lib/store";
import type { MenuItem } from "@/lib/types";
import type { DataModeOverride } from "@/lib/integrations/common";

type ExtractedMenu = {
  name: string;
  nameEn: string;
  price: number;
  description?: string;
  category?: string;
  spiceLevel?: number;
  ingredients?: { name: string; nameEn: string }[];
};

function imageFormat(type: string): "png" | "jpeg" | "webp" | "gif" {
  if (type.includes("png")) return "png";
  if (type.includes("webp")) return "webp";
  if (type.includes("gif")) return "gif";
  return "jpeg";
}

function parseJson(text: string): ExtractedMenu[] {
  const normalized = text.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const parsed = JSON.parse(normalized) as { menus?: ExtractedMenu[] } | ExtractedMenu[];
  const menus = Array.isArray(parsed) ? parsed : parsed.menus;
  if (!Array.isArray(menus) || menus.length === 0) throw new Error("Bedrock 응답에 메뉴가 없습니다.");
  return menus;
}

export async function analyzeMenu(file: File | undefined, requestedMode: DataModeOverride): Promise<{ mode: "fixture" | "live"; scanner: "fixture" | "bedrock"; menus: MenuItem[] }> {
  if (requestedMode === "fixture") {
    const menus = (await getMenus("seoul-table")).filter((menu) => !menu.id.startsWith("scan-"));
    return { mode: "fixture", scanner: "fixture", menus };
  }
  if (!file || file.size === 0) throw new Error("메뉴판 이미지를 첨부해 주세요.");
  if (!process.env.BEDROCK_MODEL_ID?.trim()) throw new Error("실사용 데모에는 BEDROCK_MODEL_ID 설정이 필요합니다.");

  const client = new BedrockRuntimeClient({ region: process.env.AWS_REGION ?? "ap-northeast-2" });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const response = await client.send(
    new ConverseCommand({
      modelId: process.env.BEDROCK_MODEL_ID,
      inferenceConfig: { temperature: 0, maxTokens: 3000 },
      messages: [
        {
          role: "user",
          content: [
            { image: { format: imageFormat(file.type), source: { bytes } } },
            {
              text: `이 한국 음식점 메뉴판을 읽고 JSON만 반환하세요. 스키마: {"menus":[{"name":"한글명","nameEn":"English name","price":9000,"category":"분류","description":"짧은 문화 설명","spiceLevel":0,"ingredients":[{"name":"추정 재료","nameEn":"English"}]}]}. 확인할 수 없는 값은 추측하지 말고 생략하세요.`,
            },
          ],
        },
      ],
    }),
  );
  const text = response.output?.message?.content?.find((item) => "text" in item)?.text;
  if (!text) throw new Error("Bedrock에서 읽을 수 있는 응답을 받지 못했습니다.");

  const menus = parseJson(text).map<MenuItem>((menu, index) => ({
    id: `scan-${Date.now()}-${index}`,
    storeId: "seoul-table",
    name: menu.name,
    nameEn: menu.nameEn,
    price: Number(menu.price) || 0,
    category: menu.category ?? "메뉴",
    description: menu.description ?? "AI가 메뉴판에서 구조화한 메뉴입니다. 매장 확인 전에는 안전으로 판정하지 않습니다.",
    emoji: "🍽️",
    spiceLevel: Math.min(5, Math.max(0, Number(menu.spiceLevel) || 0)),
    ingredients: (menu.ingredients ?? []).map((item) => ({ name: item.name, nameEn: item.nameEn })),
    crossContact: [],
  }));
  return { mode: "live", scanner: "bedrock", menus };
}
