import { ALLERGEN_BY_CODE, allergensMentionedIn } from "@/data/allergens";
import type { C002Row } from "@/data/fixtures/c002";
import type { MenuGenIngredient } from "@/lib/integrations/rda-menugen";
import type { Allergen } from "@/lib/types";

export function normalizeReferenceName(value: string): string {
  return value
    .normalize("NFC")
    .toLocaleLowerCase()
    .replace(/[\s()\[\]{}·,._\-/]+/g, "")
    .trim();
}

export function allergenIdsFromText(value: string): Allergen[] {
  const found = new Set(allergensMentionedIn(value));
  for (const match of value.matchAll(/(?:^|\D)(1[0-9]|[1-9])(?:\D|$)/g)) {
    const taxon = ALLERGEN_BY_CODE.get(Number(match[1]));
    if (taxon) found.add(taxon.id);
  }
  return [...found];
}

export function menuGenIngredientAllergens(ingredient: MenuGenIngredient): Allergen[] {
  return allergenIdsFromText(`${ingredient.name} ${ingredient.allergenInfo ?? ""}`);
}

export function c002MaterialAllergens(row: C002Row): Allergen[] {
  return allergenIdsFromText(row.RAWMTRL_NM);
}

export function referenceNamesOverlap(left: string, right: string): boolean {
  const normalizedLeft = normalizeReferenceName(left);
  const normalizedRight = normalizeReferenceName(right);
  if (!normalizedLeft || !normalizedRight) return false;
  return normalizedLeft === normalizedRight
    || (Math.min(normalizedLeft.length, normalizedRight.length) >= 2
      && (normalizedLeft.includes(normalizedRight) || normalizedRight.includes(normalizedLeft)));
}
