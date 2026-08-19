# 다중 출처 알레르겐 증거 엔진

> 이 결정의 NEIS 중심 데이터 구성은 [메뉴젠 주 근거와 WHO/IUIS 상세 분리](2026-08-19-menugen-who-iuis-evidence.md)로 대체되었다. 결정론적 근거 결합과 매장 확인 불변 규칙은 유지한다.

## Problem

기존 MVP는 시드 메뉴의 재료 플래그만 사용했다. 사용자는 VLM 음식명에 식약처 C002 제품 원재료, NEIS 음식별 알레르겐 통계, 자체 Ingredient DB, 공식 19종 taxonomy를 결합하고 실제 API 키 두 개로 응답을 검증하는 구조를 요청했다.

## Evidence

- 식약처 C002 공식 명세는 가공제품의 `PRDLST_NM`, `PRDLST_REPORT_NO`, `RAWMTRL_NM`을 제공한다.
- 2026-08-19에 NEIS `mealServiceDietInfo` 공개 엔드포인트를 서울고등학교(`B10:7010083`)로 호출해 `DDISH_NM`에 음식명과 `(5.6.10.13.18)` 형태의 1~19 코드가 포함된 정상 JSON 응답을 관찰했다.
- 같은 날 식약처 C002 sample 호출은 HTTP 200과 함께 서비스 시간 제한 `ERROR-503`을 반환했다. 따라서 HTTP 상태만으로 정상 여부를 판단할 수 없다.
- API 키 값과 유효성: 아직 제공되지 않아 Unknown.

## Goal

출처를 혼합하되 각 근거의 의미와 한계를 보존하고, 공공데이터를 특정 식당 레시피의 확정 정보로 승격하지 않는 분석 결과를 만든다.

## Requirements

- 공식 1~19 코드를 내부 taxonomy의 단일 기준으로 사용한다.
- NEIS 음식명별 표본 수, 알레르겐 등장 수와 비율을 계산한다.
- C002 신고 원재료는 제품 사례 근거로만 사용한다.
- 공공 API 장애가 메뉴 전체를 막지 않도록 상태와 폴백을 분리한다.
- 키는 서버 환경변수에서만 읽고 API 응답이나 클라이언트 번들에 노출하지 않는다.

## Alternatives

1. 모든 출처를 단순 합집합: 구현은 쉽지만 한 번 등장한 낮은 품질 근거도 확정처럼 보인다.
2. LLM에게 원본 응답을 모두 전달: 설명은 자연스럽지만 동일 입력의 재현성과 출처별 규칙이 약하다.
3. 결정론적 evidence engine 뒤에 LLM/VLM을 입력 소스로 제한: 정규화와 점수 규칙을 테스트할 수 있고 출처를 그대로 노출할 수 있다.

## Decision

결정론적 evidence engine을 선택했다. VLM 추정, 일반 조리법, Ingredient DB, NEIS 통계, C002 제품 사례를 개별 evidence로 저장하고 최대 신뢰도와 서로 다른 출처 수로 `high/possible`을 계산한다. `confirmed` 등급은 두지 않고 항상 매장 확인 필요를 유지한다.

## Trade-offs

- 설명 가능성과 테스트 가능성이 높아지는 대신 점수는 임상 확률이 아니며 향후 실측 보정이 필요하다.
- 실시간 NEIS 표본은 설정한 학교에 제한된다. 전국 통계에는 오프라인 수집·집계가 필요하다.
- hybrid 폴백은 데모 가용성을 높이지만 사용자가 실데이터로 오인하지 않도록 `LIVE/FIXTURE` 표시가 필수다.
- C002 키가 URL 경로에 들어가는 공식 규격 때문에 요청 URL을 로깅하지 않아야 한다.

## User Contribution

사용자가 네 개 데이터 소스의 조합, 해물파전 출력 예시, 두 API 키를 준비하겠다는 계획을 제공했다.

## AI Assistance

AI가 공식 API 필드와 응답을 조사하고 taxonomy, 파서, 통계 계산, evidence engine, 상태 API, UI, 테스트와 문서를 구현했다.

## Implementation

- Taxonomy: [../../data/allergens.ts](../../data/allergens.ts)
- Ingredient DB: [../../data/ingredient-db.ts](../../data/ingredient-db.ts)
- C002 client: [../../lib/integrations/mfds-c002.ts](../../lib/integrations/mfds-c002.ts)
- NEIS parser/client: [../../lib/integrations/neis.ts](../../lib/integrations/neis.ts)
- Evidence engine: [../../lib/allergen-engine.ts](../../lib/allergen-engine.ts)
- 고객 근거 UI: [../../components/AllergenEvidencePanel.tsx](../../components/AllergenEvidencePanel.tsx)

## Verification

- 공식 19종 코드 완전성: Passed by unit test.
- NEIS `DDISH_NM` 파싱과 음식별 발생률: Passed by fixture unit tests.
- 해물파전 기대 등급(밀·난류·오징어 high, 새우 possible): Passed by fixture unit test.
- 기존 안전 불변 규칙: Passed by regression tests.
- TypeScript 검사와 Next.js build: Passed.
- Docker 이미지 재빌드와 컨테이너 헬스체크: Passed.
- 고객 근거 패널과 파트너 상태 UI: Passed by browser interaction; console warning/error 0건.
- NEIS 공개 엔드포인트 응답 구조: Observed live on 2026-08-19 without a supplied project key.
- 제공 예정인 두 API 키의 유효성: Pending.

## Result

키 없이도 분석 흐름과 UI를 재현할 수 있고, 키가 설정되면 서버가 실호출 후 `LIVE` 상태와 응답 건수를 노출하는 구조가 완성됐다. 실제 키 검증만 Pending이다.

## Failed Attempts and Changes

- 처음 Ingredient DB 검색이 짧은 `새우`를 더 구체적인 `새우젓`과 역방향 부분 일치시켜 신뢰도를 과대평가했다. 검색을 exact 또는 입력이 별칭을 포함하는 방향으로 제한해 새우를 `possible`로 복구했다.
- 식약처 sample API는 HTTP 200이지만 본문이 `ERROR-503`이었다. 연결 상태는 HTTP와 서비스 `RESULT.CODE`를 함께 보도록 변경했다.

## Remaining Risks

- 점수 임계값은 실측 캘리브레이션 전이다.
- 학교 표본 선택 편향과 메뉴명 정규화 오탐이 가능하다.
- C002 제품명이 같아도 식당 사용 제품과 일치하지 않을 수 있다.
- 실제 API 키, 할당량, 운영 시간대 성공률은 아직 검증하지 않았다.

## Retrospective

정확도를 높이는 것만큼 “어떤 데이터가 무엇을 증명하지 못하는지”를 결과에 보존하는 것이 중요했다. 이 엔진의 최종 안전 장치는 점수가 아니라 매장 검증 상태다.
