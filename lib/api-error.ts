/**
 * 서버가 클라이언트에 돌려주는 오류 계약이다.
 *
 * 응답 본문에는 언어 중립적인 코드만 담고, 사람이 읽는 문장은 화면이 앱 언어로 고른다.
 * 서버 문장을 그대로 내보내면 영어·일본어·중국어로 앱을 쓰는 사용자에게도
 * 한국어 오류가 노출되므로, 서버는 문장을 만들지 않는다.
 */
export const API_ERROR_CODES = [
  // 메뉴판 스캔
  "SCAN_IMAGE_REQUIRED",
  "SCAN_IMAGE_TOO_LARGE",
  "SCAN_MODEL_NOT_CONFIGURED",
  "SCAN_MODEL_NO_OUTPUT",
  "SCAN_MODEL_MAX_TOKENS",
  "SCAN_MODEL_BLOCKED",
  "SCAN_MENU_PARSE_FAILED",
  "SCAN_ENRICH_SELECTION_INVALID",
  "SCAN_OBSERVATION_EXPIRED",
  "SCAN_FAILED",
  // 촬영 기록과 장소 연결
  "SCAN_OBSERVATION_NOT_FOUND",
  "SCAN_PLACE_REQUEST_INVALID",
  "SCAN_PLACE_CANDIDATE_FAILED",
  "SCAN_PLACE_ACTION_REQUIRED",
  "SCAN_PLACE_ALREADY_RESOLVED",
  // 메뉴와 매장 확인 질문
  "STORE_NOT_FOUND",
  "MENU_NOT_FOUND",
  "MENU_ID_REQUIRED",
  "QUESTION_NOT_FOUND",
  "QUESTION_CREATE_FAILED",
  "ANSWER_BOOLEAN_REQUIRED",
  "ANSWER_SAVE_FAILED",
  "JUDGE_INPUT_REQUIRED",
  // 주변 식당
  "REQUEST_BODY_INVALID",
  "LOCATION_REQUIRED",
  "NEARBY_LOOKUP_UNAVAILABLE",
  // 여행자 현장 답변
  "PLACE_ID_REQUIRED",
  "INVALID_REPORT",
  "INVALID_ANSWER_MODE",
  "IN_PERSON_CONFIRMATION_REQUIRED",
  "ANSWER_NOTE_REQUIRED",
  "INVALID_REPORTER_TOKEN",
  // 기준 데이터
  "DATABASE_NOT_CONFIGURED",
  "DATABASE_UNAVAILABLE",
  "KFOOD_KIND_INVALID",
  "KFOOD_STATUS_INVALID",
  "ALLERGEN_DISH_NAME_REQUIRED",
  "ALLERGEN_DATA_MODE_INVALID",
  "ALLERGEN_ANALYSIS_FAILED",
  "SPEECH_TEXT_REQUIRED",
  // 어떤 코드로도 좁히지 못한 경우
  "UNKNOWN",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

const API_ERROR_CODE_SET: ReadonlySet<string> = new Set<string>(API_ERROR_CODES);

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === "string" && API_ERROR_CODE_SET.has(value);
}

/** 라우트가 그대로 응답으로 바꿀 수 있는 오류다. `message`에는 코드만 담는다. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;

  constructor(code: ApiErrorCode, status: number) {
    super(code);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

/**
 * 화면이 던지고 받는 오류다.
 *
 * 서버가 준 코드만 옮기고 문구는 담지 않는다. 네트워크 예외처럼 코드가 없는 실패도
 * 같은 통로로 흐르므로, 브라우저가 만든 영어 메시지가 화면에 새지 않는다.
 */
export class ApiFailure extends Error {
  readonly code: unknown;

  constructor(code: unknown) {
    super("API_FAILURE");
    this.name = "ApiFailure";
    this.code = code;
  }
}

export function apiError(code: ApiErrorCode, status: number): ApiError {
  return new ApiError(code, status);
}

/**
 * 임의의 예외를 응답 가능한 오류로 좁힌다.
 *
 * 도메인 계층은 `throw new Error("MENU_NOT_FOUND")`처럼 코드 문자열만 던지므로,
 * 그 코드가 계약에 있으면 살리고 상태 코드는 호출부가 준 표에서 찾는다.
 * 계약에 없는 예외는 내부 사정이므로 문장을 밖으로 내보내지 않고 fallback으로 접는다.
 */
export function toApiError(
  error: unknown,
  fallback: ApiErrorCode,
  fallbackStatus = 500,
  statusByCode: Partial<Record<ApiErrorCode, number>> = {},
): ApiError {
  if (error instanceof ApiError) return error;
  const raw = error instanceof Error ? error.message : "";
  if (isApiErrorCode(raw)) return new ApiError(raw, statusByCode[raw] ?? fallbackStatus);
  return new ApiError(fallback, statusByCode[fallback] ?? fallbackStatus);
}
