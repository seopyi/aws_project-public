import { createHash } from "node:crypto";
import type { MenuItem } from "@/lib/types";

export type MenuSourceChangeType = "new" | "changed" | "unchanged" | "retired";

export interface MenuSourceItemSnapshot {
  itemKey: string;
  digest: string;
  payload: Record<string, unknown>;
  retired: boolean;
}

export interface MenuSourceItemChange {
  itemKey: string;
  type: MenuSourceChangeType;
  previousDigest?: string;
  currentDigest?: string;
  current?: MenuSourceItemSnapshot;
}

export interface MenuSourceDiff {
  changes: MenuSourceItemChange[];
  counts: Record<MenuSourceChangeType, number>;
  sourceDigest: string;
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

function digest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}

export function menuSourceSnapshot(menu: MenuItem): MenuSourceItemSnapshot {
  const payload = canonical({
    id: menu.id,
    storeId: menu.storeId,
    name: menu.name,
    nameEn: menu.nameEn,
    category: menu.category,
    ingredients: menu.ingredients,
    crossContact: menu.crossContact,
    provenance: menu.provenance,
  }) as Record<string, unknown>;
  return { itemKey: menu.id, digest: digest(payload), payload, retired: false };
}

export function diffMenuSourceItems(
  previous: MenuSourceItemSnapshot[],
  current: MenuSourceItemSnapshot[],
): MenuSourceDiff {
  const previousByKey = new Map(previous.map((item) => [item.itemKey, item]));
  const currentByKey = new Map(current.map((item) => [item.itemKey, item]));
  const changes: MenuSourceItemChange[] = [];

  for (const item of [...current].sort((a, b) => a.itemKey.localeCompare(b.itemKey))) {
    const before = previousByKey.get(item.itemKey);
    const type: MenuSourceChangeType = !before || before.retired
      ? "new"
      : before.digest === item.digest ? "unchanged" : "changed";
    changes.push({
      itemKey: item.itemKey,
      type,
      ...(before ? { previousDigest: before.digest } : {}),
      currentDigest: item.digest,
      current: item,
    });
  }

  for (const item of [...previous].sort((a, b) => a.itemKey.localeCompare(b.itemKey))) {
    if (!item.retired && !currentByKey.has(item.itemKey)) {
      changes.push({ itemKey: item.itemKey, type: "retired", previousDigest: item.digest });
    }
  }

  const counts: MenuSourceDiff["counts"] = { new: 0, changed: 0, unchanged: 0, retired: 0 };
  for (const change of changes) counts[change.type] += 1;
  const sourceDigest = digest(current
    .map((item) => ({ itemKey: item.itemKey, digest: item.digest }))
    .sort((a, b) => a.itemKey.localeCompare(b.itemKey)));
  return { changes, counts, sourceDigest };
}
