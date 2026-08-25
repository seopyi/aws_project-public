import { findPlaceDataLinks, PlaceDataLinkConflictError, upsertExactPlaceDataLink } from "@/lib/db/place-data-link-repository";
import { franchiseDisclosureForExactKakaoPlace } from "@/lib/franchise-allergen-catalog";
import type { KakaoPlace, PlaceDataLink } from "@/lib/restaurant-types";

export async function resolveFranchisePlaceDataLinks(places: KakaoPlace[]): Promise<Map<string, PlaceDataLink>> {
  const links = await findPlaceDataLinks(places.map((place) => place.id), "franchise-brand");
  for (const place of places) {
    if (links.has(place.id)) continue;
    const disclosure = franchiseDisclosureForExactKakaoPlace(place);
    if (!disclosure) continue;
    try {
      const link = await upsertExactPlaceDataLink({
        place,
        targetType: "franchise-brand",
        targetId: disclosure.brandId,
        matchMethod: "brand-alias-exact",
        matchSignals: ["kakao-food-category", "brand-alias-prefix-exact"],
        sourceDataVersion: disclosure.dataAsOf,
      });
      links.set(place.id, link);
    } catch (error) {
      if (!(error instanceof PlaceDataLinkConflictError)) throw error;
    }
  }
  return links;
}
