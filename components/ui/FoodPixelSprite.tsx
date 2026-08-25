import type { CSSProperties } from "react";

type FoodSpriteKind = "stew" | "bibimbap" | "ricecake" | "riceball" | "grill";

type FoodLike = {
  name: string;
  nameEn?: string;
  category?: string;
  emoji?: string;
};

const SPRITE_X: Record<FoodSpriteKind, string> = {
  stew: "-8px",
  bibimbap: "-81px",
  ricecake: "-153px",
  riceball: "-226px",
  grill: "-298px",
};

function resolveFoodSprite(food: FoodLike): FoodSpriteKind | null {
  const value = `${food.name} ${food.nameEn ?? ""} ${food.category ?? ""}`.toLowerCase();
  if (/비빔밥|bibimbap|mixed rice/.test(value)) return "bibimbap";
  if (/떡볶이|떡국|떡|tteok|rice cake/.test(value)) return "ricecake";
  if (/주먹밥|삼각김밥|김밥|onigiri|rice ball|gimbap/.test(value)) return "riceball";
  if (/불고기|제육|갈비|구이|전|파전|돈가스|튀김|치킨|피자|버거|샌드위치|grill|barbecue|pancake|cutlet|fried|chicken|pizza|burger|sandwich/.test(value)) return "grill";
  if (/찌개|전골|탕|국|라면|국수|냉면|파스타|stew|soup|noodle|ramen|pasta|kimchi/.test(value)) return "stew";
  return null;
}

export function FoodPixelSprite({ food, size = "md", className = "" }: { food: FoodLike; size?: "sm" | "md" | "lg"; className?: string }) {
  const kind = resolveFoodSprite(food);
  if (!kind) return <span className={`food-pixel-fallback ${className}`} aria-hidden="true">{food.emoji ?? "🍽️"}</span>;
  return (
    <span
      className={`food-pixel-sprite food-pixel-sprite--${size} ${className}`}
      style={{ "--food-sprite-x": SPRITE_X[kind] } as CSSProperties}
      aria-hidden="true"
      data-food-sprite={kind}
    />
  );
}
