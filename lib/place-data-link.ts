import { normalizeReferenceName } from "@/lib/allergen-reference";
import type { KakaoPlace } from "@/lib/restaurant-types";
import type { SeoulTourismRestaurantIdentity } from "@/lib/seoul-tourism-restaurant-match";

export function districtFromKakaoPlace(place: KakaoPlace): string | undefined {
  const match = `${place.roadAddressName} ${place.addressName}`.match(/([가-힣]{1,8}(?:구|군))/);
  return match?.[1];
}

export function normalizedTourismRestaurantFullName(candidate: SeoulTourismRestaurantIdentity): string {
  return normalizeReferenceName(`${candidate.nameKo}${candidate.branchKo ?? ""}`);
}

function baseDistrictPeerCount(
  candidate: SeoulTourismRestaurantIdentity,
  candidates: SeoulTourismRestaurantIdentity[],
): number {
  if (candidate.baseDistrictPeerCount !== undefined) return candidate.baseDistrictPeerCount;
  const name = normalizeReferenceName(candidate.nameKo);
  const district = normalizeReferenceName(candidate.regionKo ?? "");
  return candidates.filter((peer) => (
    normalizeReferenceName(peer.nameKo) === name
      && normalizeReferenceName(peer.regionKo ?? "") === district
  )).length;
}

function fullNameDistrictPeerCount(
  candidate: SeoulTourismRestaurantIdentity,
  candidates: SeoulTourismRestaurantIdentity[],
): number {
  if (candidate.fullNameDistrictPeerCount !== undefined) return candidate.fullNameDistrictPeerCount;
  const fullName = normalizedTourismRestaurantFullName(candidate);
  const district = normalizeReferenceName(candidate.regionKo ?? "");
  return candidates.filter((peer) => (
    normalizedTourismRestaurantFullName(peer) === fullName
      && normalizeReferenceName(peer.regionKo ?? "") === district
  )).length;
}

/**
 * 상호·자치구가 완전 일치하고 해당 조합이 데이터셋에서 유일할 때 확정한다.
 * 지점이 있으면 상호+지점 전체가 일치해야 하며, 동명·동지점 충돌 행은 자동 연결에서 제외한다.
 */
export function exactSeoulTourismRestaurantCandidate(
  place: KakaoPlace,
  candidates: SeoulTourismRestaurantIdentity[],
): SeoulTourismRestaurantIdentity | undefined {
  const placeName = normalizeReferenceName(place.placeName);
  const district = normalizeReferenceName(districtFromKakaoPlace(place) ?? "");
  if (!placeName || !district) return undefined;

  const exact = candidates.filter((candidate) => {
    const branch = normalizeReferenceName(candidate.branchKo ?? "");
    const candidateDistrict = normalizeReferenceName(candidate.regionKo ?? "");
    if (district !== candidateDistrict) return false;
    if (branch) {
      return placeName === normalizedTourismRestaurantFullName(candidate)
        && fullNameDistrictPeerCount(candidate, candidates) === 1;
    }
    return placeName === normalizeReferenceName(candidate.nameKo)
      && baseDistrictPeerCount(candidate, candidates) === 1;
  });
  return exact.length === 1 ? exact[0] : undefined;
}
