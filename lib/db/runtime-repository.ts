/**
 * 런타임 PostgreSQL 저장소의 공개 파사드.
 * 기존 호출 계약은 유지하고 메뉴·스캔·질문·현장 제보의 트랜잭션 구현은 도메인별 모듈에 둔다.
 */
export {
  getDishKnowledgeFromDatabase,
  getMenuFromDatabase,
  getMenusFromDatabase,
  saveScannedMenusToDatabase,
  syncDishKnowledgeCatalogInDatabase,
  syncFranchiseMenusInDatabase,
} from "@/lib/db/runtime/catalog-repository";
export type { MenuSourceSyncSummary } from "@/lib/db/runtime/catalog-repository";

export {
  getScanObservationFromDatabase,
  recordScanPlaceCandidateInDatabase,
  resolveScanPlaceCandidateInDatabase,
  saveLiveScanToDatabase,
} from "@/lib/db/runtime/scan-repository";

export {
  answerQuestionInDatabase,
  createQuestionInDatabase,
  getQuestionFromDatabase,
  getQuestionsFromDatabase,
  verifyMenuInDatabase,
} from "@/lib/db/runtime/question-repository";

export {
  getPlaceQuestionReportSummariesFromDatabase,
  savePlaceQuestionReportToDatabase,
} from "@/lib/db/runtime/place-report-repository";

export { resetDemoInDatabase } from "@/lib/db/runtime/state-repository";
