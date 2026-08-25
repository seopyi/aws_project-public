import {
  answerQuestionInDatabase,
  createQuestionInDatabase,
  getDishKnowledgeFromDatabase,
  getMenuFromDatabase,
  getMenusFromDatabase,
  getPlaceQuestionReportSummariesFromDatabase,
  getQuestionFromDatabase,
  getQuestionsFromDatabase,
  getScanObservationFromDatabase,
  recordScanPlaceCandidateInDatabase,
  resetDemoInDatabase,
  resolveScanPlaceCandidateInDatabase,
  saveLiveScanToDatabase,
  savePlaceQuestionReportToDatabase,
  saveScannedMenusToDatabase,
  syncDishKnowledgeCatalogInDatabase,
  verifyMenuInDatabase,
} from "@/lib/db/runtime-repository";
import type {
  DishKnowledgeRecord,
  MenuItem,
  PlaceQuestionReportDraft,
  PlaceQuestionReportSummary,
  Question,
  RuntimeState,
  ScanObservation,
  ScanPlaceReference,
  ScanRestaurantHints,
} from "@/lib/types";

/** API 호출부가 저장 기술을 알지 않도록 유지하는 PostgreSQL 저장소 파사드다. */
export const getMenus = (storeId: string): Promise<MenuItem[]> => getMenusFromDatabase(storeId);

export const getMenu = (menuId: string): Promise<MenuItem | undefined> => getMenuFromDatabase(menuId);

export const saveScannedMenus = (menus: MenuItem[]): Promise<void> => saveScannedMenusToDatabase(menus);

export const getDishKnowledge = (names: string[]): Promise<DishKnowledgeRecord[]> => getDishKnowledgeFromDatabase(names);

export const syncDishKnowledgeCatalog = (records: DishKnowledgeRecord[]): Promise<number> => (
  syncDishKnowledgeCatalogInDatabase(records)
);

export const saveLiveScan = (
  menus: MenuItem[],
  incomingKnowledge: DishKnowledgeRecord[],
  restaurantHints?: ScanRestaurantHints,
): Promise<ScanObservation> => saveLiveScanToDatabase(menus, incomingKnowledge, restaurantHints);

export const getScanObservation = (observationId: string): Promise<ScanObservation | undefined> => (
  getScanObservationFromDatabase(observationId)
);

export const recordScanPlaceCandidate = (
  observationId: string,
  candidate: ScanPlaceReference,
): Promise<ScanObservation> => recordScanPlaceCandidateInDatabase(observationId, candidate);

export const resolveScanPlaceCandidate = (
  observationId: string,
  action: "confirm" | "dismiss",
): Promise<ScanObservation> => resolveScanPlaceCandidateInDatabase(observationId, action);

export const getQuestions = (
  storeId: string,
  status?: Question["status"],
): Promise<Question[]> => getQuestionsFromDatabase(storeId, status);

export const getQuestion = (questionId: string): Promise<Question | undefined> => getQuestionFromDatabase(questionId);

export const createQuestion = (menuId: string): Promise<Question> => createQuestionInDatabase(menuId);

export const answerQuestion = (questionId: string, answer: boolean): Promise<Question> => (
  answerQuestionInDatabase(questionId, answer)
);

export const verifyMenu = (menuId: string): Promise<MenuItem> => verifyMenuInDatabase(menuId);

export const savePlaceQuestionReport = (
  draft: PlaceQuestionReportDraft,
  reporterToken: string,
) => savePlaceQuestionReportToDatabase(draft, reporterToken);

export const getPlaceQuestionReportSummaries = (
  placeId: string,
): Promise<PlaceQuestionReportSummary[]> => getPlaceQuestionReportSummariesFromDatabase(placeId);

export const resetDemo = (): Promise<RuntimeState> => resetDemoInDatabase();
