# 메뉴젠·C002 알레르기 근거를 DB 우선 snapshot으로 전환

## Problem

알레르기 분석은 농진청 메뉴젠과 식약처 C002를 요청 시점마다 호출했다. PostgreSQL에는 한식 카탈로그 800개, 레시피 537개, 재료 5,933행만 있었고 메뉴젠·C002 전용 테이블은 없었다. 외부 API 지연·호출 제한·장애가 메뉴 상세 응답에 직접 전파됐으며, 기존 레시피 재료와 공공 알레르기 근거도 미리 연결되지 않았다.

## Evidence

- 변경 전 실제 PostgreSQL 테이블에는 메뉴젠·C002·알레르기 근거 테이블이나 컬럼이 없었다.
- 메뉴젠 전체 원본은 API `totalCount` 기준 음식 3,250개였다.
- C002 전체 원본은 API `total_count` 기준 1,068,877행이었다.
- 식품안전나라 C002는 구현 당일 12시 이후 `ERROR-503`과 제한 운영 메시지를 반환했다.
- WHO/IUIS snapshot 두 파일은 합계 약 0.5MB이고 읽기 전용 상세 참조로 사용한다.

## Goal

앱 요청은 PostgreSQL snapshot을 먼저 조회하고, DB에 일치 근거가 없을 때만 외부 API를 사용한다. 원본 출처·동기화 실행·실패·수신/적재 건수를 보존하고 기존 재료를 식약처 19종 근거에 연결한다.

## Requirements

- 메뉴젠 음식·재료·알레르기 원본을 PostgreSQL에 적재한다.
- C002 전체 원본을 순회하되 가공제품 보조 사례라는 증거 한계를 유지한다.
- 실패한 전체 동기화를 완료 페이지 다음부터 재개할 수 있어야 한다.
- WHO/IUIS는 판정용 운영 데이터가 아니므로 버전 고정 JSON을 유지한다.
- DB나 API에 근거가 없어도 안전으로 승격하지 않고 매장 확인 경계를 유지한다.

## Alternatives

1. API 실시간 조회만 유지: 구현은 단순하지만 외부 장애와 호출 제한이 사용자 요청에 직접 영향을 준다.
2. API 응답 TTL 캐시만 추가: 반복 호출은 줄지만 전체 snapshot 버전과 재료 사전 매핑을 증명하기 어렵다.
3. 모든 원본 행을 그대로 PostgreSQL에 복제: 재현성은 높지만 C002 100만 행 이상을 사용 목적과 무관하게 중복 저장한다.
4. DB 우선 snapshot + API miss fallback: 메뉴젠은 원본을 정규화하고 C002는 전체를 순회해 제품×알레르겐 대표 보조 사례로 축약한다.

## Decision

네 번째 안을 선택했다. `menugen_dishes`, `menugen_ingredients`, `mfds_c002_materials`, `ingredient_allergen_evidence`, `reference_sync_runs`를 추가했다. 메뉴젠은 음식과 재료 원본 및 raw payload를 저장한다. C002는 같은 제품·알레르겐의 제조보고 사례가 반복되므로 전체 원본을 순회하되 제품×알레르겐 조합별 대표 사례와 raw payload를 저장한다.

앱 분석은 DB snapshot → 외부 API 순서로 조회한다. 기존 레시피·실행 메뉴·음식 지식의 재료명은 정규화한 뒤 taxonomy, 메뉴젠, C002 근거와 연결한다. 동기화는 페이지별 트랜잭션, 실행 ID, 실패 기록, 재시도를 사용하고 `--resume`으로 이어받는다.

## Trade-offs

- API 장애와 요청 경로 지연 의존성은 줄지만 PostgreSQL 용량과 주기적 동기화 운영이 추가된다.
- C002 대표 사례 축약은 중복 저장을 줄이지만 모든 제조사 행을 질의하는 분석에는 사용할 수 없다. 원본 API의 총 순회 건수와 대표 raw payload는 별도로 보존한다.
- 부분 문자열 제품 매칭은 누락을 줄이지만 오탐 가능성이 있어 C002 신뢰도는 기존처럼 0.42로 제한한다.
- WHO/IUIS JSON은 DB 없이 읽을 수 있지만 갱신 시 새 snapshot 생성과 배포가 필요하다.

## User Contribution

사용자는 외부 API 조회 비용과 장애를 문제로 지적하고 메뉴젠·C002를 DB화하되 WHO/IUIS는 정적 참조로 분리하자는 방향을 결정했다. 또한 기존 재료까지 알레르기 근거에 한 번에 연결하도록 요청했다.

## AI Assistance

Codex는 현재 DB와 연동 코드를 조사하고, 스키마·동기화·재개·DB 우선 저장소·매핑·테스트·문서를 구현했다. 공공 API 원본 건수와 제한 운영 응답을 실제 호출로 확인했다.

## Implementation

- `db/migrations/004_db_first_allergen_reference_data.sql`: snapshot·근거·동기화 실행 테이블
- `scripts/db/sync-allergen-reference-data.ts`: 전체 순회, 재시도, 재개, 대표 사례 축약, 매핑 재생성
- `lib/db/allergen-reference-repository.ts`: DB 우선 메뉴젠·C002·재료 근거 조회
- `lib/allergen-engine.ts`: 저장된 재료 근거 결합
- `lib/integrations/rda-menugen.ts`, `lib/integrations/mfds-c002.ts`: DB miss 시 API fallback과 페이지 fetch 계약
- `compose.yaml`, `package.json`: 로컬·Docker 반복 실행 명령

## Verification

- TypeScript typecheck: Passed.
- 단위 테스트: 112개 중 105 Passed, 7 Skipped, 0 Failed. Skipped는 DB 환경변수가 없는 기본 테스트 프로세스의 기존 DB 통합 테스트다.
- 실제 PostgreSQL 통합 테스트: 6/6 Passed.
- Next.js 16.3.1 프로덕션 빌드: Passed.
- 실행 중 `/api/health`: HTTP 200, PostgreSQL 카탈로그와 알레르기 참조 건수 반환 확인.
- 메뉴젠 실제 전체 동기화: 3,250/3,250 음식, 22,582 재료 적재, 실행 상태 `completed`.
- 재료 근거 재생성: 9,438행. 메뉴젠 7,839, C002 1,034, taxonomy 565.
- 기존 레시피 고유 재료: 691개 중 220개가 하나 이상의 근거와 연결됨. 이 수치는 정확도나 안전률이 아니라 현재 명칭 연결 범위다.
- C002 실제 전체 동기화: Pending. 전체 1,068,877행을 확인했으나 제한 운영 시간의 `ERROR-503`으로 중단됐다. 제한 전 검증한 첫 1,000행 snapshot은 DB에 남아 있다.

## Result

메뉴젠은 외부 API 없이 PostgreSQL snapshot에서 조회 가능한 상태가 됐고, 기존 재료별 근거 테이블이 생성됐다. C002도 같은 스키마·동기화·재개 경로는 구현됐으나 제공기관 제한시간 밖에서 전체 실행을 완료해야 한다. 안전 판정 경계는 변경하지 않아 미확인 정보는 계속 매장 확인이 필요하다.

## Failed Attempts and Changes

- 첫 동기화 스크립트의 top-level await가 현재 CJS 변환 설정에서 실패해 `main()`으로 감쌌다.
- 메뉴젠 페이지 크기 100은 API가 `요청 페이지 형식 오류`를 반환해 공식 동작이 확인된 20으로 제한했다.
- 동시성 8은 메뉴젠 타임아웃을 발생시켜 2~4로 낮추고 최대 3회 재시도와 실패 지점 재개를 추가했다.
- 메뉴젠 74페이지가 20초 제한을 넘겨 실패한 뒤 60초 제한과 `--resume`으로 3,250행 전체를 완료했다.
- C002 전체 동기화는 구현 문제가 아니라 제공기관 제한 운영 `ERROR-503`으로 보류됐다.

## Remaining Risks

- C002 전체 적재와 최종 대표 사례 행 수는 제한시간 밖에서 검증해야 한다.
- C002 100만 행 전체 순회의 실제 소요 시간·RDS I/O·저장 용량은 아직 측정하지 않았다.
- 재료명 별칭과 부분 문자열 매칭의 정밀도·재현율은 라벨링 표본으로 검증하지 않았다.
- 메뉴젠·C002 표준 레시피와 가공제품 신고 사례는 특정 식당의 실제 조리·교차오염을 증명하지 않는다.

## Retrospective

공공 API를 연결했다는 사실보다 원본 버전, 실패, 부분 적재, 대표 사례 축약을 운영 데이터로 명시하는 것이 중요했다. DB화는 가용성과 재현성을 개선하는 수단이지만 알레르기 안전 보증을 만들지는 않는다.
