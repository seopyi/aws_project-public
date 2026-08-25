import { C002_FIXTURE, type C002Row } from "@/data/fixtures/c002";
import { lookupStoredC002 } from "@/lib/db/allergen-reference-repository";
import type { DataSourceStatus } from "@/lib/types";
import { dataMode, withTimeout, type DataModeOverride } from "@/lib/integrations/common";

type C002Response = {
  C002?: {
    total_count?: string;
    RESULT?: { CODE?: string; MSG?: string };
    row?: C002Row[];
  };
};

export interface C002Lookup {
  rows: C002Row[];
  status: DataSourceStatus;
}

function fixtureRows(terms: string[]): C002Row[] {
  if (terms.length === 0) return C002_FIXTURE;
  return C002_FIXTURE.filter((row) => terms.some((term) => row.PRDLST_NM.includes(term) || term.includes(row.PRDLST_NM)));
}

export interface C002Page {
  rows: C002Row[];
  code: string;
  message: string;
  totalCount?: number;
}

async function requestC002(key: string, term?: string, start = 1, end = 30): Promise<C002Page> {
  const filter = term ? `/PRDLST_NM=${encodeURIComponent(term)}` : "";
  const url = `https://openapi.foodsafetykorea.go.kr/api/${encodeURIComponent(key)}/C002/json/${start}/${end}${filter}`;
  const response = await fetch(url, { signal: withTimeout(), cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = (await response.json()) as C002Response;
  const service = payload.C002;
  return {
    rows: Array.isArray(service?.row) ? service.row : [],
    code: service?.RESULT?.CODE ?? "UNKNOWN",
    message: service?.RESULT?.MSG ?? "응답 메시지가 없습니다.",
    totalCount: service?.total_count === undefined ? undefined : Number(service.total_count),
  };
}

export function fetchC002Page(key: string, start: number, end: number, term?: string): Promise<C002Page> {
  if (!key.trim()) throw new Error("MFDS_API_KEY가 설정되지 않았습니다.");
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end - start + 1 > 1000) {
    throw new Error("C002 조회 범위는 1 이상, 페이지당 최대 1000건이어야 합니다.");
  }
  return requestC002(key.trim(), term, start, end);
}

export async function lookupC002(terms: string[], modeOverride?: DataModeOverride): Promise<C002Lookup> {
  const checkedAt = new Date().toISOString();
  const key = process.env.MFDS_API_KEY?.trim();
  const mode = dataMode(modeOverride);
  if (mode === "fixture") {
    const rows = fixtureRows(terms);
    return {
      rows,
      status: {
        id: "mfds-c002", name: "식약처 C002 (보조)", configured: Boolean(key), reachable: true, healthy: true,
        mode: "fixture", message: "목데이터 데모 · 내장 C002 fixture", recordCount: rows.length, checkedAt,
      },
    };
  }
  const stored = await lookupStoredC002(terms);
  if (stored.items.length > 0) return {
    rows: stored.items,
    status: {
      id: "mfds-c002", name: "식약처 C002 (보조)", configured: true, reachable: true, healthy: true,
      mode: "live", message: stored.message, recordCount: stored.items.length, checkedAt: stored.checkedAt,
    },
  };
  if (!key) return {
    rows: [],
    status: {
      id: "mfds-c002", name: "식약처 C002 (보조)", configured: stored.available, reachable: stored.available, healthy: stored.available,
      mode: "live", message: stored.available
        ? "PostgreSQL C002 스냅샷에 일치 제품이 없고 API 키도 없습니다."
        : "실사용 데모: MFDS_API_KEY가 설정되지 않았습니다.",
      recordCount: 0, checkedAt,
    },
  };

  try {
    const uniqueTerms = [...new Set(terms.filter(Boolean))].slice(0, 4);
    const results = await Promise.all(uniqueTerms.map((term) => requestC002(key, term, 1, 30)));
    const rows = results.flatMap((result) => result.rows);
    const errors = results.filter((result) => result.code !== "INFO-000" && result.code !== "INFO-200");
    return {
      rows,
      status: {
        id: "mfds-c002", name: "식약처 C002 (보조)", configured: true, reachable: true, healthy: errors.length === 0,
        mode: "live", message: errors[0]?.message ?? "정상 응답", recordCount: rows.length, checkedAt,
      },
    };
  } catch (error) {
    const rows = mode === "hybrid" ? fixtureRows(terms) : [];
    return {
      rows,
      status: {
        id: "mfds-c002", name: "식약처 C002 (보조)", configured: true, reachable: false, healthy: false,
        mode: rows.length ? "fixture" : "live", message: `실호출 실패: ${error instanceof Error ? error.message : "unknown"}`, recordCount: rows.length, checkedAt,
      },
    };
  }
}

export async function checkC002Connection(): Promise<DataSourceStatus> {
  const checkedAt = new Date().toISOString();
  const key = process.env.MFDS_API_KEY?.trim();
  const stored = await lookupStoredC002(["간장"]);
  if (stored.items.length > 0) return {
    id: "mfds-c002", name: "식약처 C002 (보조)", configured: true, reachable: true, healthy: true,
    mode: "live", message: stored.message, recordCount: stored.items.length, checkedAt: stored.checkedAt,
  };
  if (!key) return {
    id: "mfds-c002", name: "식약처 C002 (보조)", configured: stored.available, reachable: stored.available, healthy: stored.available,
    mode: stored.available ? "live" : "fixture",
    message: stored.available ? "C002 DB 스냅샷은 연결됐지만 상태 확인 제품이 없습니다." : "MFDS_API_KEY가 설정되지 않았습니다.", checkedAt,
  };
  try {
    const result = await requestC002(key, undefined, 1, 1);
    const healthy = result.code === "INFO-000" || result.code === "INFO-200";
    return { id: "mfds-c002", name: "식약처 C002 (보조)", configured: true, reachable: true, healthy, mode: "live", message: `${result.code}: ${result.message}`, recordCount: result.rows.length, checkedAt };
  } catch (error) {
    return { id: "mfds-c002", name: "식약처 C002 (보조)", configured: true, reachable: false, healthy: false, mode: "live", message: error instanceof Error ? error.message : "호출 실패", checkedAt };
  }
}
