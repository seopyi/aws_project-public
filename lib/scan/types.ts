import type { AppLanguage, DishKnowledgeRecord, LocalizedText, MenuItem, ScanRestaurantHints } from "@/lib/types";

export type ExtractedMenuIdentity = {
  name: string;
  price: number;
  category?: string;
  ocrConfidence?: number;
  ocrVerified?: boolean;
};

export type ExtractedMenuDocument = {
  menus: ExtractedMenuIdentity[];
  restaurantHints?: ScanRestaurantHints;
};

export type GeneratedMenuKnowledge = {
  name: string;
  nameEn?: string;
  description?: string;
  descriptions?: Partial<Record<AppLanguage, string>>;
  category?: string;
  spiceLevel?: number;
  typicalIngredients?: Array<{ name?: string; nameEn?: string }>;
  cultureGuide?: Partial<{
    taste: LocalizedText;
    texture: LocalizedText;
    similarTo: LocalizedText;
    howToEat: LocalizedText[];
    pairing: LocalizedText;
    orderTip: LocalizedText;
  }>;
};

export interface MenuAnalysisResult {
  mode: "fixture" | "live";
  scanner: "fixture" | "bedrock" | "clova-bedrock";
  menus: MenuItem[];
  restaurantHints?: ScanRestaurantHints;
  knowledgeRecords: DishKnowledgeRecord[];
  knowledgeStats: { reused: number; created: number; officialLocalizations: number };
}
