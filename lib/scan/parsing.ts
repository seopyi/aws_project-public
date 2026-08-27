import { apiError } from "@/lib/api-error";
import { normalizeFoodText } from "@/lib/food-text";
import type { ClovaOcrDocument } from "@/lib/integrations/clova-ocr";
import type { LocalizedText } from "@/lib/types";
import type { ExtractedMenuDocument, GeneratedMenuKnowledge } from "@/lib/scan/types";

export function boundedText(value: unknown, maximum: number): string {
  return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}

export function validLocalizedText(value: unknown): value is LocalizedText {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<LocalizedText>;
  return boundedText(candidate.ko, 300).length > 0 && boundedText(candidate.en, 300).length > 0;
}

export function cleanLocalizedText(value: LocalizedText): LocalizedText {
  const ja = boundedText(value.ja, 300);
  const zh = boundedText(value.zh, 300);
  return {
    ko: boundedText(value.ko, 300),
    en: boundedText(value.en, 300),
    ...(ja ? { ja } : {}),
    ...(zh ? { zh } : {}),
  };
}

export function imageFormat(type: string): "png" | "jpeg" | "webp" | "gif" {
  if (type.includes("png")) return "png";
  if (type.includes("webp")) return "webp";
  if (type.includes("gif")) return "gif";
  return "jpeg";
}

function unwrapJson(textValue: string): unknown {
  const normalized = textValue.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  return JSON.parse(normalized) as unknown;
}

function menuArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object" && Array.isArray((value as { menus?: unknown[] }).menus)) return (value as { menus: unknown[] }).menus;
  throw apiError("SCAN_MENU_PARSE_FAILED", 502);
}

export function parseMenuDocument(textValue: string, ocrDocument?: ClovaOcrDocument): ExtractedMenuDocument {
  const parsed = unwrapJson(textValue);
  const menus = menuArray(parsed).slice(0, 30).map((value) => {
    const item = value && typeof value === "object" ? value as Record<string, unknown> : {};
    const name = boundedText(item.name, 100);
    if (!name) throw apiError("SCAN_MENU_PARSE_FAILED", 502);
    const sourceIndexes = Array.isArray(item.sourceFieldIndexes)
      ? [...new Set(item.sourceFieldIndexes.map(Number).filter(Number.isInteger))]
      : [];
    const evidence = ocrDocument?.fields.filter((field) => sourceIndexes.includes(field.index)) ?? [];
    const evidenceText = normalizeFoodText(evidence.map((field) => field.text).join(""));
    const normalizedName = normalizeFoodText(name);
    const evidenceDigits = evidence.map((field) => field.text).join("").replace(/\D/g, "");
    const price = Math.max(0, Number(item.price) || 0);
    const priceVerified = price > 0 && evidenceDigits.includes(String(price));
    const ocrConfidence = evidence.length > 0
      ? evidence.reduce((sum, field) => sum + field.confidence, 0) / evidence.length
      : 0;
    const ocrVerified = !ocrDocument || (
      evidence.length > 0
      && ocrConfidence >= 0.8
      && normalizedName.length > 0
      && evidenceText.includes(normalizedName)
      && priceVerified
    );
    return {
      name,
      price,
      ...(boundedText(item.category, 60) ? { category: boundedText(item.category, 60) } : {}),
      ...(ocrDocument ? { ocrConfidence, ocrVerified } : {}),
    };
  });
  const restaurant = parsed && typeof parsed === "object"
    ? (parsed as { restaurant?: Record<string, unknown> }).restaurant
    : undefined;
  const nameText = boundedText(restaurant?.nameText, 120);
  const phoneText = boundedText(restaurant?.phoneText, 40);
  const addressText = boundedText(restaurant?.addressText, 200);
  const restaurantHints = nameText || phoneText || addressText ? {
    ...(nameText ? { nameText } : {}),
    ...(phoneText ? { phoneText } : {}),
    ...(addressText ? { addressText } : {}),
  } : undefined;
  return { menus, ...(restaurantHints ? { restaurantHints } : {}) };
}

export function parseGeneratedKnowledge(textValue: string): GeneratedMenuKnowledge[] {
  return menuArray(unwrapJson(textValue)).slice(0, 30).map((value) => {
    const item = value && typeof value === "object" ? value as GeneratedMenuKnowledge : { name: "" };
    return { ...item, name: boundedText(item.name, 100) };
  }).filter((item) => item.name);
}
