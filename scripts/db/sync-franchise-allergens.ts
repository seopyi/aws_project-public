import { FRANCHISE_ALLERGEN_CATALOG, franchiseMenuItems } from "@/lib/franchise-allergen-catalog";
import { closeDatabasePool } from "@/lib/db/pool";
import { syncFranchiseMenusInDatabase } from "@/lib/db/runtime-repository";

async function main(): Promise<void> {
  const menus = franchiseMenuItems();
  const result = await syncFranchiseMenusInDatabase(menus, FRANCHISE_ALLERGEN_CATALOG.meta.generatedAt);
  console.log(`프랜차이즈 공개 알레르기 메뉴 ${menus.length}개를 동기화했습니다.`);
  console.log(result.reused
    ? "동일한 원천 버전과 digest가 이미 기록되어 변경 이력을 추가하지 않았습니다."
    : `변경 요약: 신규 ${result.counts.new} · 변경 ${result.counts.changed} · 유지 ${result.counts.unchanged} · 종료 ${result.counts.retired}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeDatabasePool);
