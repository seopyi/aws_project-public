import { normalizeReferenceName } from "@/lib/allergen-reference";
import { districtFromKakaoPlace, exactSeoulTourismRestaurantCandidate } from "@/lib/place-data-link";
import type { KakaoPlace, SeoulTourismRestaurantCandidate } from "@/lib/restaurant-types";

export interface SeoulTourismRestaurantIdentity {
  sourceRestaurantId: string;
  sourceDataVersion?: string;
  nameKo: string;
  nameEn?: string;
  nameJa?: string;
  nameZhCn?: string;
  nameZhTw?: string;
  regionKo?: string;
  branchKo?: string;
  menuCount: number;
  baseDistrictPeerCount?: number;
  fullNameDistrictPeerCount?: number;
}

export function isEligibleTourismRestaurantIdentity(candidate: SeoulTourismRestaurantIdentity): boolean {
  const hasBranch = Boolean(normalizeReferenceName(candidate.branchKo ?? ""));
  const peerCount = hasBranch ? candidate.fullNameDistrictPeerCount : candidate.baseDistrictPeerCount;
  return peerCount === undefined || peerCount === 1;
}

export function scoreSeoulTourismRestaurantCandidate(
  place: KakaoPlace,
  candidate: SeoulTourismRestaurantIdentity,
): Omit<SeoulTourismRestaurantCandidate, "menus"> | undefined {
  const placeName = normalizeReferenceName(place.placeName);
  const candidateName = normalizeReferenceName(candidate.nameKo);
  const candidateBranch = normalizeReferenceName(candidate.branchKo ?? "");
  const fullCandidateName = normalizeReferenceName(`${candidate.nameKo}${candidate.branchKo ?? ""}`);
  const signals: string[] = [];
  let score = 0;

  if (candidateBranch && placeName === fullCandidateName) {
    score = 95;
    signals.push("name-and-branch-exact");
  } else if (placeName === candidateName) {
    score = 80;
    signals.push("name-exact");
  } else if (candidateName.length >= 3 && placeName.startsWith(candidateName)) {
    score = 55;
    signals.push("place-name-extends-dataset-name");
  } else if (placeName.length >= 3 && candidateName.startsWith(placeName)) {
    score = 50;
    signals.push("dataset-name-extends-place-name");
  } else {
    return undefined;
  }

  const district = districtFromKakaoPlace(place);
  if (district && candidate.regionKo && normalizeReferenceName(district) === normalizeReferenceName(candidate.regionKo)) {
    score += 15;
    signals.push("district-match");
  }
  if (candidateBranch && placeName.includes(candidateBranch)) {
    score += 10;
    signals.push("branch-match");
  }

  return { ...candidate, score: Math.min(100, score), signals };
}

export function rankSeoulTourismRestaurantCandidates(
  place: KakaoPlace,
  candidates: SeoulTourismRestaurantIdentity[],
): { status: "exact" | "suggested" | "ambiguous"; candidates: Array<Omit<SeoulTourismRestaurantCandidate, "menus">> } | undefined {
  const placeDistrict = normalizeReferenceName(districtFromKakaoPlace(place) ?? "");
  const eligibleCandidates = candidates.filter((candidate) => {
    if (!isEligibleTourismRestaurantIdentity(candidate)) return false;
    const candidateDistrict = normalizeReferenceName(candidate.regionKo ?? "");
    return Boolean(placeDistrict && candidateDistrict && placeDistrict === candidateDistrict);
  });
  const ranked = eligibleCandidates
    .map((candidate) => scoreSeoulTourismRestaurantCandidate(place, candidate))
    .filter((candidate): candidate is Omit<SeoulTourismRestaurantCandidate, "menus"> => Boolean(candidate))
    .sort((left, right) => right.score - left.score
      || right.menuCount - left.menuCount
      || left.sourceRestaurantId.localeCompare(right.sourceRestaurantId))
    .slice(0, 5);
  if (!ranked.length) return undefined;
  const exact = exactSeoulTourismRestaurantCandidate(place, eligibleCandidates);
  if (exact) {
    const exactRanked = ranked.find((candidate) => candidate.sourceRestaurantId === exact.sourceRestaurantId);
    if (exactRanked) {
      const uniqueSignal = exact.branchKo ? "unique-name-branch-district" : "unique-name-district";
      return {
        status: "exact",
        candidates: [
          { ...exactRanked, signals: [...exactRanked.signals, uniqueSignal] },
          ...ranked.filter((candidate) => candidate.sourceRestaurantId !== exact.sourceRestaurantId),
        ],
      };
    }
  }
  const gap = ranked[0].score - (ranked[1]?.score ?? 0);
  return {
    status: ranked[0].score >= 90 && (ranked.length === 1 || gap >= 10) ? "suggested" : "ambiguous",
    candidates: ranked,
  };
}
