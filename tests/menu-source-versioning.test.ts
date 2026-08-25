import assert from "node:assert/strict";
import test from "node:test";
import { diffMenuSourceItems, menuSourceSnapshot } from "@/lib/menu-source-versioning";
import type { MenuItem } from "@/lib/types";

function menu(id: string, name = id): MenuItem {
  return {
    id,
    storeId: "brand",
    name,
    nameEn: name,
    price: 0,
    category: "메뉴",
    description: "",
    emoji: "🍽️",
    spiceLevel: 0,
    ingredients: [{ name: "밀", nameEn: "Wheat", allergens: ["wheat"] }],
    crossContact: [],
  };
}

test("메뉴 동기화에서 신규·변경·유지·종료를 구분한다", () => {
  const previous = [menuSourceSnapshot(menu("same")), menuSourceSnapshot(menu("changed")), menuSourceSnapshot(menu("retired"))];
  const current = [menuSourceSnapshot(menu("same")), menuSourceSnapshot(menu("changed", "새 이름")), menuSourceSnapshot(menu("new"))];
  const diff = diffMenuSourceItems(previous, current);
  assert.deepEqual(diff.counts, { new: 1, changed: 1, unchanged: 1, retired: 1 });
  assert.equal(diff.changes.find((item) => item.itemKey === "changed")?.type, "changed");
  assert.equal(diff.changes.find((item) => item.itemKey === "retired")?.currentDigest, undefined);
});

test("입력 순서가 달라도 동일한 원천 digest를 만든다", () => {
  const left = [menuSourceSnapshot(menu("a")), menuSourceSnapshot(menu("b"))];
  const right = [left[1], left[0]];
  assert.equal(diffMenuSourceItems([], left).sourceDigest, diffMenuSourceItems([], right).sourceDigest);
});
