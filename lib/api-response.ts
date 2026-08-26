import { NextResponse } from "next/server";
import { toApiError, type ApiErrorCode } from "@/lib/api-error";

type StatusByCode = Partial<Record<ApiErrorCode, number>>;

export interface RouteErrorPolicy {
  /** 코드로 좁히지 못한 예외에 사용할 코드다. */
  fallback: ApiErrorCode;
  /** fallback과 표에 없는 코드의 기본 HTTP 상태다. */
  fallbackStatus?: number;
  /** 도메인 코드별 HTTP 상태다. */
  statusByCode?: StatusByCode;
}

/** 오류 응답은 언제나 코드 하나만 담는다. 서버가 만든 문장은 내보내지 않는다. */
export function apiErrorResponse(code: ApiErrorCode, status: number, extra?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ error: code, ...extra }, { status });
}

/**
 * 라우트마다 반복되던 try/catch와 상태 코드 계산을 한곳에 모은다.
 *
 * 핸들러가 `NextResponse`를 돌려주면 그대로 내보내고, 일반 값이면 200 JSON으로 감싼다.
 * 어떤 예외도 밖으로 새지 않으므로 라우트는 성공 경로만 기술하면 된다.
 */
export async function handleRoute(
  run: () => Promise<NextResponse | Record<string, unknown>>,
  policy: RouteErrorPolicy,
): Promise<NextResponse> {
  try {
    const result = await run();
    return result instanceof NextResponse ? result : NextResponse.json(result);
  } catch (error) {
    const failure = toApiError(error, policy.fallback, policy.fallbackStatus ?? 500, policy.statusByCode);
    if (failure.status >= 500) console.error(`API ${failure.code}`, error);
    return apiErrorResponse(failure.code, failure.status);
  }
}
