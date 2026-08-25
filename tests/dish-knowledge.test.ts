import assert from "node:assert/strict";
import test from "node:test";
import { seedMenus } from "@/data/seed";
import { POPULAR_DISH_KNOWLEDGE, popularDishKnowledgeForName } from "@/data/popular-dish-guides";
import { curatedDishKnowledge, dishKnowledgeLookupKeys, mergeDishKnowledge, normalizeDishName } from "@/lib/dish-knowledge";

test("공백·기호가 다른 같은 음식명은 하나의 재사용 키로 정규화한다", () => {
  assert.equal(normalizeDishName(" 김치 찌개 "), normalizeDishName("김치-찌개"));
});

test("대표 음식 지식은 가격과 매장 검증 정보를 포함하지 않는다", () => {
  const menu = seedMenus[0];
  const knowledge = curatedDishKnowledge(menu, "2026-08-21T00:00:00.000Z");
  assert.equal(knowledge.nameKo, menu.name);
  assert.equal(knowledge.typicalIngredients.length, menu.ingredients.length);
  assert.equal("price" in knowledge, false);
  assert.equal("verifiedAt" in knowledge, false);
});

test("인기 메뉴 가이드는 약칭을 같은 음식으로 연결하고 4개 언어 설명을 제공한다", () => {
  assert.ok(POPULAR_DISH_KNOWLEDGE.length >= 18);
  const yeopdduk = popularDishKnowledgeForName("엽떡");
  assert.ok(yeopdduk?.cultureGuide);
  assert.equal(yeopdduk.nameKo, "엽기떡볶이");
  assert.match(yeopdduk.cultureGuide.pairing.ko, /허니콤보/);
  assert.ok(yeopdduk.cultureGuide.taste.ja);
  assert.ok(yeopdduk.cultureGuide.taste.zh);
  assert.ok(dishKnowledgeLookupKeys(yeopdduk).includes(normalizeDishName("동대문엽기떡볶이")));
});

test("재관찰은 기존 검수 콘텐츠를 덮지 않고 관찰 횟수만 올린다", () => {
  const existing = curatedDishKnowledge(seedMenus[0], "2026-08-20T00:00:00.000Z");
  existing.observationCount = 2;
  const incoming = { ...existing, description: "AI가 새로 만든 설명", source: "ai-generated" as const };
  const merged = mergeDishKnowledge(existing, incoming, "2026-08-21T00:00:00.000Z");
  assert.equal(merged.description, existing.description);
  assert.equal(merged.observationCount, 3);
  assert.equal(merged.lastSeenAt, "2026-08-21T00:00:00.000Z");
});
