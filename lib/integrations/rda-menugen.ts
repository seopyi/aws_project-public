import { XMLParser } from "fast-xml-parser";
import { MENUGEN_XML_FIXTURE } from "@/data/fixtures/menugen";
import { lookupStoredMenuGen } from "@/lib/db/allergen-reference-repository";
import type { DataSourceStatus } from "@/lib/types";
import { dataMode, withTimeout, type DataModeOverride } from "@/lib/integrations/common";

const DEFAULT_ENDPOINT = "https://apis.data.go.kr/1390803/AgriFood/FdFood1/getKoreanFoodFdFoodList1";

type XmlValue = string | number | boolean | null | XmlRecord | XmlValue[];
type XmlRecord = { [key: string]: XmlValue };

export interface MenuGenIngredient {
  code?: string;
  name: string;
  nameEn?: string;
  weightGrams?: number;
  allergenInfo?: string;
  foodGroup?: string;
  source?: string;
}

export interface MenuGenDish {
  code?: string;
  name: string;
  category?: string;
  weightGrams?: number;
  ingredients: MenuGenIngredient[];
}

export interface MenuGenLookup {
  dishes: MenuGenDish[];
  status: DataSourceStatus;
}

export interface ParsedMenuGenResponse {
  dishes: MenuGenDish[];
  resultCode: string;
  resultMessage: string;
  totalCount?: number;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: true,
  trimValues: true,
});

function asRecord(value: XmlValue | undefined): XmlRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as XmlRecord : undefined;
}

function asArray(value: XmlValue | undefined): XmlValue[] {
  return value === undefined || value === null ? [] : Array.isArray(value) ? value : [value];
}

function normalizedKey(value: string): string {
  return value.toLowerCase().replaceAll("_", "").replaceAll("-", "");
}

function valueByKeys(record: XmlRecord | undefined, keys: string[]): XmlValue | undefined {
  if (!record) return undefined;
  const targets = new Set(keys.map(normalizedKey));
  const entry = Object.entries(record).find(([key]) => targets.has(normalizedKey(key)));
  return entry?.[1];
}

function stringValue(value: XmlValue | undefined): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}

function numberValue(value: XmlValue | undefined): number | undefined {
  const parsed = Number(stringValue(value));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function valuesByKey(value: XmlValue, target: string, output: XmlValue[] = []): XmlValue[] {
  if (Array.isArray(value)) {
    for (const child of value) valuesByKey(child, target, output);
  } else {
    const record = asRecord(value);
    if (record) for (const [key, child] of Object.entries(record)) {
      if (normalizedKey(key) === normalizedKey(target)) output.push(...asArray(child));
      valuesByKey(child, target, output);
    }
  }
  return output;
}

function firstDeepString(root: XmlValue, keys: string[]): string | undefined {
  for (const key of keys) {
    for (const value of valuesByKey(root, key)) {
      const result = stringValue(value);
      if (result) return result;
    }
  }
  return undefined;
}

function normalizeFoodName(value: string): string {
  return value.toLowerCase().replace(/[\s()\[\]·._-]/g, "");
}

function parseIngredient(value: XmlValue): MenuGenIngredient | undefined {
  const record = asRecord(value);
  const name = stringValue(valueByKeys(record, ["food_Nm", "food_Name", "foodNm", "fd_Nm"]));
  if (!name) return undefined;
  return {
    code: stringValue(valueByKeys(record, ["food_Code", "foodCode"])),
    name,
    nameEn: stringValue(valueByKeys(record, ["food_Eng_Nm", "fd_Eng_Nm", "foodEngNm"])),
    weightGrams: numberValue(valueByKeys(record, ["food_Wght", "food_Wt", "foodWeight", "weight"])),
    allergenInfo: stringValue(valueByKeys(record, ["allrgy_Info", "allergy_Info", "allergen_Info", "allrgyInfo"])),
    foodGroup: stringValue(valueByKeys(record, ["std_Food_Grupp_Nm", "onslf_Std_Food_Grupp_Nm", "food_Group_Nm"])),
    source: stringValue(valueByKeys(record, ["std_Food_Origin_Nm", "food_Origin_Nm", "source"])),
  };
}

function parseDish(value: XmlValue): MenuGenDish | undefined {
  const record = asRecord(value);
  const name = stringValue(valueByKeys(record, ["fd_Nm", "food_Name", "dish_Name", "fdName"]));
  if (!record || !name) return undefined;
  const foodList = asRecord(valueByKeys(record, ["food_List", "foodList", "ingredients"]));
  const foodValues = asArray(valueByKeys(foodList, ["food", "item", "ingredient"]));
  const ingredients = foodValues.map(parseIngredient).filter((item): item is MenuGenIngredient => Boolean(item));
  return {
    code: stringValue(valueByKeys(record, ["fd_Code", "dish_Code", "fdCode"])),
    name,
    category: stringValue(valueByKeys(record, ["fd_Grupp_Nm", "upper_Fd_Grupp_Nm", "category"])),
    weightGrams: numberValue(valueByKeys(record, ["fd_Wght", "food_Weight", "weight"])),
    ingredients,
  };
}

export function parseMenuGenXml(xml: string): ParsedMenuGenResponse {
  let root: XmlValue;
  try {
    root = parser.parse(xml) as XmlValue;
  } catch {
    throw new Error("메뉴젠 XML을 해석할 수 없습니다.");
  }

  const serviceError = firstDeepString(root, ["errMsg", "returnAuthMsg"]);
  if (serviceError) throw new Error(serviceError);

  const dishes = valuesByKey(root, "item").map(parseDish).filter((item): item is MenuGenDish => Boolean(item));
  const resultCode = firstDeepString(root, ["result_Code", "resultCode"]) ?? (dishes.length ? "200" : "UNKNOWN");
  const resultMessage = firstDeepString(root, ["result_Msg", "resultMessage"]) ?? "응답 메시지가 없습니다.";
  const totalCount = numberValue(valuesByKey(root, "totalCount")[0]);
  return { dishes, resultCode, resultMessage, totalCount };
}

function filterDishes(dishes: MenuGenDish[], dishName: string): MenuGenDish[] {
  const target = normalizeFoodName(dishName);
  return dishes.filter((dish) => {
    const candidate = normalizeFoodName(dish.name);
    return candidate === target || candidate.includes(target) || target.includes(candidate);
  });
}

export function normalizeMenuGenEndpoint(configured?: string): string {
  const value = configured?.trim() || DEFAULT_ENDPOINT;
  if (value.endsWith("/FdFood1") || value.endsWith("/FdFood")) return DEFAULT_ENDPOINT;
  return value.endsWith("/FdFoodCkry1") ? `${value}/getKoreanFoodFdFoodCkryList1` : value;
}

function resolveEndpoint(): string {
  return normalizeMenuGenEndpoint(process.env.RDA_MENUGEN_ENDPOINT);
}

function serviceKeyQuery(key: string): string {
  return key.includes("%") ? key : encodeURIComponent(key);
}

function menuGenTimeout(): number {
  const configured = Number(process.env.RDA_MENUGEN_TIMEOUT_MS);
  return Number.isFinite(configured) ? Math.min(Math.max(configured, 8000), 60000) : 20000;
}

async function requestMenuGen(
  key: string,
  dishName: string,
  pageSize = process.env.RDA_MENUGEN_PAGE_SIZE?.trim() || "20",
  pageNumber = 1,
): Promise<ParsedMenuGenResponse> {
  const url = new URL(resolveEndpoint());
  url.searchParams.set("service_Type", "xml");
  url.searchParams.set("Page_No", String(pageNumber));
  url.searchParams.set("Page_Size", pageSize);
  if (dishName.trim()) url.searchParams.set("food_Name", dishName.trim());
  const separator = url.search ? "&" : "?";
  const response = await fetch(`${url.toString()}${separator}serviceKey=${serviceKeyQuery(key)}`, {
    signal: withTimeout(menuGenTimeout()),
    cache: "no-store",
    headers: { Accept: "application/xml, text/xml;q=0.9" },
  });
  const xml = await response.text();
  if (!response.ok) {
    try {
      const detail = parseMenuGenXml(xml);
      throw new Error(`HTTP ${response.status}: ${detail.resultMessage}`);
    } catch (error) {
      throw new Error(error instanceof Error && !error.message.startsWith("메뉴젠 XML") ? error.message : `HTTP ${response.status}`);
    }
  }
  return parseMenuGenXml(xml);
}

export function fetchMenuGenPage(
  key: string,
  pageNumber: number,
  pageSize: number,
  dishName = "",
): Promise<ParsedMenuGenResponse> {
  if (!key.trim()) throw new Error("RDA_MENUGEN_API_KEY가 설정되지 않았습니다.");
  if (!Number.isInteger(pageNumber) || pageNumber < 1) throw new Error("메뉴젠 페이지 번호는 1 이상이어야 합니다.");
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) throw new Error("메뉴젠 페이지 크기는 1~1000이어야 합니다.");
  return requestMenuGen(key.trim(), dishName, String(pageSize), pageNumber);
}

function isSuccess(result: ParsedMenuGenResponse): boolean {
  return ["00", "0", "200", "INFO-000"].includes(result.resultCode) || result.dishes.length > 0;
}

function fixtureLookup(dishName: string): ParsedMenuGenResponse {
  const parsed = parseMenuGenXml(MENUGEN_XML_FIXTURE);
  return { ...parsed, dishes: filterDishes(parsed.dishes, dishName) };
}

export async function lookupMenuGen(dishName: string, modeOverride?: DataModeOverride): Promise<MenuGenLookup> {
  const checkedAt = new Date().toISOString();
  const key = process.env.RDA_MENUGEN_API_KEY?.trim();
  const mode = dataMode(modeOverride);
  if (mode === "fixture") {
    const fixture = fixtureLookup(dishName);
    return {
      dishes: fixture.dishes,
      status: {
        id: "rda-menugen", name: "농진청 메뉴젠", configured: Boolean(key), reachable: true, healthy: true,
        mode: "fixture", message: "목데이터 데모 · 내장 XML fixture", recordCount: fixture.dishes.length, checkedAt,
      },
    };
  }
  const stored = await lookupStoredMenuGen(dishName);
  if (stored.items.length > 0) return {
    dishes: stored.items,
    status: {
      id: "rda-menugen", name: "농진청 메뉴젠", configured: true, reachable: true, healthy: true,
      mode: "live", message: stored.message, recordCount: stored.items.length, checkedAt: stored.checkedAt,
    },
  };
  if (!key) return {
    dishes: [],
    status: {
      id: "rda-menugen", name: "농진청 메뉴젠", configured: stored.available, reachable: stored.available, healthy: false,
      mode: "live", message: stored.available
        ? "PostgreSQL 메뉴젠 스냅샷에 일치 음식이 없고 RDA_MENUGEN_API_KEY도 없습니다."
        : "실사용 데모: RDA_MENUGEN_API_KEY가 설정되지 않았습니다.",
      recordCount: 0, checkedAt,
    },
  };

  try {
    const result = await requestMenuGen(key, dishName);
    const dishes = filterDishes(result.dishes, dishName);
    return {
      dishes,
      status: {
        id: "rda-menugen", name: "농진청 메뉴젠", configured: true, reachable: true, healthy: isSuccess(result),
        mode: "live", message: `${result.resultCode}: ${result.resultMessage}`, recordCount: dishes.length, checkedAt,
      },
    };
  } catch (error) {
    const fixture = mode === "hybrid" ? fixtureLookup(dishName) : undefined;
    return {
      dishes: fixture?.dishes ?? [],
      status: {
        id: "rda-menugen", name: "농진청 메뉴젠", configured: true, reachable: false, healthy: false,
        mode: fixture ? "fixture" : "live", message: `실호출 실패: ${error instanceof Error ? error.message : "unknown"}`,
        recordCount: fixture?.dishes.length ?? 0, checkedAt,
      },
    };
  }
}

export async function checkMenuGenConnection(): Promise<DataSourceStatus> {
  const checkedAt = new Date().toISOString();
  const key = process.env.RDA_MENUGEN_API_KEY?.trim();
  const stored = await lookupStoredMenuGen(process.env.RDA_MENUGEN_HEALTH_QUERY?.trim() || "김치찌개");
  if (stored.items.length > 0) return {
    id: "rda-menugen", name: "농진청 메뉴젠", configured: true, reachable: true, healthy: true,
    mode: "live", message: stored.message, recordCount: stored.items.length, checkedAt: stored.checkedAt,
  };
  if (!key) return {
    id: "rda-menugen", name: "농진청 메뉴젠", configured: stored.available, reachable: stored.available, healthy: stored.available,
    mode: stored.available ? "live" : "fixture",
    message: stored.available ? "메뉴젠 DB 스냅샷은 연결됐지만 상태 확인 음식이 없습니다." : "RDA_MENUGEN_API_KEY가 설정되지 않았습니다.", checkedAt,
  };
  try {
    const result = await requestMenuGen(key, process.env.RDA_MENUGEN_HEALTH_QUERY?.trim() || "김치찌개", "1");
    const healthy = isSuccess(result);
    return {
      id: "rda-menugen", name: "농진청 메뉴젠", configured: true, reachable: true, healthy, mode: "live",
      message: `${result.resultCode}: ${result.resultMessage}`, recordCount: result.dishes.length, checkedAt,
    };
  } catch (error) {
    return {
      id: "rda-menugen", name: "농진청 메뉴젠", configured: true, reachable: false, healthy: false, mode: "live",
      message: error instanceof Error ? error.message : "호출 실패", checkedAt,
    };
  }
}
