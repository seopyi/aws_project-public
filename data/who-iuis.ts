import type { Allergen, IuisProteinDetail } from "@/lib/types";

export interface IuisMatchRule {
  prefixes?: string[];
  names?: string[];
}

// WHO/IUIS 이름은 식품 분류가 아니라 종(species) 유래 단백질 명명 체계다.
// 같은 종인 달걀/닭고기, 우유/쇠고기는 단백질 이름을 명시해 용도를 분리한다.
export const IUIS_MATCH_RULES: Partial<Record<Allergen, IuisMatchRule>> = {
  egg: { names: ["Gal d 1", "Gal d 2", "Gal d 3", "Gal d 4", "Gal d 6"] },
  milk: { names: ["Bos d 4", "Bos d 5", "Bos d 7", "Bos d 8", "Bos d 9", "Bos d 10", "Bos d 11", "Bos d 12"] },
  buckwheat: { prefixes: ["Fag e"] },
  peanut: { prefixes: ["Ara h"] },
  soy: { prefixes: ["Gly m"] },
  wheat: { prefixes: ["Tri a"] },
  mackerel: { prefixes: ["Sco s", "Ras k"] },
  crab: { prefixes: ["Cha f", "Chi o", "Por t", "Scy p"] },
  shrimp: { prefixes: ["Pen a", "Pen i", "Pen m", "Met e", "Lit v"] },
  pork: { prefixes: ["Sus s"] },
  peach: { prefixes: ["Pru p"] },
  tomato: { prefixes: ["Sola l"] },
  walnut: { prefixes: ["Jug r"] },
  chicken: { names: ["Gal d 5", "Gal d 7", "Gal d 8", "Gal d 9", "Gal d 10"] },
  beef: { names: ["Bos d 6", "Bos d 13"] },
  squid: { prefixes: ["Tod p"] },
  shellfish: { prefixes: ["Hal m", "Myt e", "Cra g", "Hel as"] },
  "pine-nut": { prefixes: ["Pin p"] },
};

const SEARCH_URL = "https://allergen.org/search.php";

// 네트워크 없이도 역할 분리와 UI를 검증할 수 있는 최소 공식 항목 snapshot.
export const IUIS_FALLBACK: Partial<Record<Allergen, IuisProteinDetail[]>> = {
  egg: [
    { name: "Gal d 1", biochemicalName: "Ovomucoid", molecularMass: "28 kDa", sourceSpecies: "Gallus domesticus (G. gallus)", officialUrl: "https://allergen.org/viewallergen.php?aid=335", updatedAt: "2019-08-27" },
    { name: "Gal d 2", biochemicalName: "Ovalbumin", molecularMass: "44 kDa", sourceSpecies: "Gallus domesticus (G. gallus)", officialUrl: SEARCH_URL, updatedAt: "2019-08-27" },
  ],
  milk: [
    { name: "Bos d 4", biochemicalName: "Alpha-lactalbumin", molecularMass: "14.2 kDa", sourceSpecies: "Bos domesticus (Bos taurus)", officialUrl: "https://allergen.org/viewallergen.php?aid=162", updatedAt: "2020-05-13" },
  ],
  wheat: [
    { name: "Tri a 19", biochemicalName: "Omega-5 gliadin", molecularMass: "65 kDa", sourceSpecies: "Triticum aestivum", officialUrl: SEARCH_URL },
  ],
  shrimp: [
    { name: "Pen a 1", biochemicalName: "Tropomyosin", molecularMass: "36 kDa", sourceSpecies: "Penaeus aztecus", officialUrl: SEARCH_URL },
  ],
  pork: [
    { name: "Sus s 1", biochemicalName: "Serum albumin", molecularMass: "60 kDa", sourceSpecies: "Sus scrofa", officialUrl: SEARCH_URL, updatedAt: "2019-09-26" },
  ],
  chicken: [
    { name: "Gal d 5", biochemicalName: "Serum albumin, alpha-livetin", molecularMass: "69 kDa", sourceSpecies: "Gallus domesticus (G. gallus)", officialUrl: SEARCH_URL, updatedAt: "2025-08-25" },
  ],
  beef: [
    { name: "Bos d 6", biochemicalName: "Serum albumin", molecularMass: "67 kDa", sourceSpecies: "Bos domesticus (Bos taurus)", officialUrl: SEARCH_URL, updatedAt: "2019-07-19" },
  ],
  squid: [
    { name: "Tod p 1", biochemicalName: "Tropomyosin", molecularMass: "38 kDa", sourceSpecies: "Todarodes pacificus", officialUrl: SEARCH_URL },
  ],
};
