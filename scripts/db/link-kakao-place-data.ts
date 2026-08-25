import { closeDatabasePool } from "@/lib/db/pool";
import { matchKakaoPlacesToSeoulTourismRestaurants } from "@/lib/db/seoul-tourism-restaurant-repository";
import { franchiseDisclosureForExactKakaoPlace } from "@/lib/franchise-allergen-catalog";
import { resolveFranchisePlaceDataLinks } from "@/lib/franchise-place-link";
import { searchKakaoPlaces } from "@/lib/integrations/kakao-local";

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1]?.trim() : undefined;
}

function coordinate(name: string, fallback: number): number {
  const value = Number(argument(name));
  return Number.isFinite(value) ? value : fallback;
}

async function main(): Promise<void> {
  const positional = process.argv.slice(2).filter((value) => !value.startsWith("--"));
  const query = argument("--query") ?? positional[0];
  const apply = process.argv.includes("--apply") || positional[1] === "apply";
  if (!query) throw new Error("--query에 확인할 상호나 브랜드를 지정해 주세요. 예: --query 설빙 --dry-run");
  if (apply && (process.argv.includes("--dry-run") || positional[1] === "dry-run")) throw new Error("apply와 dry-run은 함께 사용할 수 없습니다.");

  const latitude = coordinate("--latitude", 37.497942);
  const longitude = coordinate("--longitude", 127.027621);

  const lookup = await searchKakaoPlaces(query, latitude, longitude, "live", { radiusMeters: 20_000, size: 15 });
  if (!lookup.status.healthy) throw new Error(lookup.status.message);

  const tourismMatches = await matchKakaoPlacesToSeoulTourismRestaurants(lookup.places, { persistExact: apply });
  const franchiseLinks = apply ? await resolveFranchisePlaceDataLinks(lookup.places) : new Map();
  const rows = lookup.places.map((place) => {
    const tourism = tourismMatches.get(place.id);
    const franchise = franchiseLinks.get(place.id);
    const franchiseDisclosure = franchiseDisclosureForExactKakaoPlace(place);
    return {
      kakaoPlaceId: place.id,
      placeName: place.placeName,
      address: place.roadAddressName || place.addressName,
      tourismStatus: tourism?.status ?? "unlinked",
      tourismTargetId: tourism?.candidates[0]?.sourceRestaurantId ?? null,
      tourismMenuCount: tourism?.candidates[0]?.menuCount ?? 0,
      franchiseStatus: franchise ? "exact-persisted" : franchiseDisclosure ? (apply ? "conflict-or-unlinked" : "exact-dry-run") : "unlinked",
      franchiseTargetId: franchise?.targetId ?? franchiseDisclosure?.brandId ?? null,
    };
  });
  const exactTourism = rows.filter((row) => row.tourismStatus === "exact").length;
  const ambiguousTourism = rows.filter((row) => row.tourismStatus === "ambiguous" || row.tourismStatus === "suggested").length;
  const franchiseExact = rows.filter((row) => row.franchiseStatus.startsWith("exact")).length;
  process.stdout.write(`${JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    query,
    received: rows.length,
    summary: {
      exactTourism,
      ambiguousTourism,
      franchiseExact,
      unlinked: rows.filter((row) => row.tourismStatus === "unlinked" && row.franchiseStatus === "unlinked").length,
    },
    rows,
  }, null, 2)}\n`);
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(() => closeDatabasePool());
