import assert from "node:assert/strict";
import test from "node:test";
import { filterKakaoDocumentsForQuery, type KakaoDocument } from "@/lib/integrations/kakao-local";

const documents: KakaoDocument[] = [
  {
    id: "sulbing",
    place_name: "설빙 강남역점",
    category_group_code: "CE7",
    category_name: "음식점 > 카페 > 테마카페 > 디저트카페 > 설빙",
    x: "127.02",
    y: "37.49",
  },
  {
    id: "chicken",
    place_name: "구로토종통닭",
    category_group_code: "FD6",
    category_name: "음식점 > 한식 > 육류,고기 > 닭요리",
    x: "127.03",
    y: "37.50",
  },
  ...[2, 3, 4].map<KakaoDocument>((number) => ({
    id: `sulbing-${number}`,
    place_name: `설빙 테스트${number}점`,
    category_group_code: "CE7",
    category_name: "음식점 > 카페 > 테마카페 > 디저트카페 > 설빙",
    x: String(127.02 + number / 100),
    y: String(37.49 + number / 100),
  })),
  {
    id: "bakery",
    place_name: "동네베이커리",
    category_group_code: "FD6",
    category_name: "음식점 > 간식 > 제과,베이커리",
    x: "127.04",
    y: "37.51",
  },
  {
    id: "finance",
    place_name: "유씨케이설빙",
    category_group_code: "",
    category_name: "금융,보험 > 금융서비스",
    x: "127.05",
    y: "37.52",
  },
];

test("빙수 검색은 설빙과 디저트 업종을 포함하고 통닭·비식음 장소를 제외한다", () => {
  const result = filterKakaoDocumentsForQuery(documents, "빙수");
  assert.ok(result.some((document) => document.id === "sulbing"));
  assert.ok(result.some((document) => document.id === "bakery"));
  assert.ok(!result.some((document) => document.id === "chicken"));
  assert.ok(!result.some((document) => document.id === "finance"));
});

test("설빙 브랜드 검색은 가까운 CE7 지점 세 곳만 반환한다", () => {
  const result = filterKakaoDocumentsForQuery(documents, "설빙");
  assert.deepEqual(result.map((document) => document.id), ["sulbing", "sulbing-2", "sulbing-3"]);
});

test("일반 음식 검색은 FD6 음식점을 유지하고 무관한 카페를 추가하지 않는다", () => {
  const result = filterKakaoDocumentsForQuery(documents, "파스타");
  assert.deepEqual(result.map((document) => document.id), ["chicken", "bakery"]);
});
