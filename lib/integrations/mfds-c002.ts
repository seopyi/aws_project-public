import { C002_FIXTURE, type C002Row } from "@/data/fixtures/c002";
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

async function requestC002(key: string, term?: string, end = 30): Promise<{ rows: C002Row[]; code: string; message: string }> {
  const filter = term ? `/PRDLST_NM=${encodeURIComponent(term)}` : "";
  const url = `https://openapi.foodsafetykorea.go.kr/api/${encodeURIComponent(key)}/C002/json/1/${end}${filter}`;
  const response = await fetch(url, { signal: withTimeout(), cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = (await response.json()) as C002Response;
  const service = payload.C002;
  return {
    rows: Array.isArray(service?.row) ? service.row : [],
    code: service?.RESULT?.CODE ?? "UNKNOWN",
    message: service?.RESULT?.MSG ?? "응답 메시지가 없습니다.",
  };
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
  if (!key) return {
    rows: [],
    status: {
      id: "mfds-c002", name: "식약처 C002 (보조)", configured: false, reachable: false, healthy: false,
      mode: "live", message: "실사용 데모: MFDS_API_KEY가 설정되지 않았습니다.", recordCount: 0, checkedAt,
    },
  };

  try {
    const uniqueTerms = [...new Set(terms.filter(Boolean))].slice(0, 4);
    const results = await Promise.all(uniqueTerms.map((term) => requestC002(key, term)));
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
  if (!key) return { id: "mfds-c002", name: "식약처 C002 (보조)", configured: false, reachable: false, healthy: false, mode: "fixture", message: "MFDS_API_KEY가 설정되지 않았습니다.", checkedAt };
  try {
    const result = await requestC002(key, undefined, 1);
    const healthy = result.code === "INFO-000" || result.code === "INFO-200";
    return { id: "mfds-c002", name: "식약처 C002 (보조)", configured: true, reachable: true, healthy, mode: "live", message: `${result.code}: ${result.message}`, recordCount: result.rows.length, checkedAt };
  } catch (error) {
    return { id: "mfds-c002", name: "식약처 C002 (보조)", configured: true, reachable: false, healthy: false, mode: "live", message: error instanceof Error ? error.message : "호출 실패", checkedAt };
  }
}
