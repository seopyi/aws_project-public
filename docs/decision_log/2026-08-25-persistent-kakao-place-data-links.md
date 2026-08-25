# 카카오 장소와 관광·프랜차이즈 데이터의 영구 정확 연결

## Problem

주변 검색은 카카오 장소를 반환했지만 서울관광재단 식당과 프랜차이즈 브랜드 연결은 요청마다 상호 문자열로 다시 추론했다. 특히 관광 데이터의 `설빙`은 기본 상호가 2자라 기존 3자 이상 접두 후보 SQL에서 제외되어, 실제 적재된 `강남역점`·`교대역점` 메뉴가 있어도 카카오 지점은 `unlinked`로 보였다. 후보와 실제 장소 연결도 같은 화면에서 구별하기 어려웠다.

## Evidence

- 서울관광재단 적재 데이터는 식당 32,250개와 메뉴 873,117개지만 카카오 장소 ID·상세 주소·전화·좌표가 없다.
- 적재 데이터에는 `설빙 강남역점` ID `109123`(메뉴 93개), `설빙 교대역점` ID `107591`(10개)이 있고 `설빙 양재역점`은 없다.
- 라이브 카카오 검색은 강남역점 ID `23998451`, 교대역점 `26644153`, 양재역점 `1960076037`을 반환했다.
- 프랜차이즈 워크북 30개 시트 중 출처가 기록되어 사용 중인 범위는 4개 브랜드 272개 메뉴다.
- 기존 후보 매칭의 한계와 안전 경계는 [카카오 장소와 공공 메뉴 데이터의 후보 매칭 계층](2026-08-21-kakao-public-menu-candidate-matching.md)에 기록되어 있다.

## Goal

같은 장소임을 재현 가능한 강한 신호로 판단할 수 있는 관광 식당과 프랜차이즈 지점만 카카오 장소 ID에 영구 연결하고, 장소 동일성과 메뉴의 현재성·지점 판매 여부·알레르기 판정 가능 범위를 분리한다.

## Requirements

- 관광 식당 자동 연결은 정규화한 상호+지점명 완전 일치, 자치구 일치, 유일 후보를 모두 요구한다.
- 지점명이 없거나 동명 후보가 둘 이상이거나 지역이 다르면 영구 확정하지 않는다.
- 동일 카카오 장소와 대상 유형의 다른 대상을 자동으로 덮어쓰지 않는다.
- 프랜차이즈 브랜드에는 여러 카카오 지점을 연결할 수 있다.
- 장소가 정확해도 2023 공공 메뉴나 브랜드 공개표를 지점의 현재 판매 메뉴로 승격하지 않는다.
- 기존 `kakao-place-id` 자체 메뉴 DB 경로를 가장 강한 근거로 유지한다.

## Alternatives

1. 요청 단위 후보 매칭만 유지: 오연결 확정은 피하지만 같은 정확 판정을 반복하고 사용자가 실제 연결 여부를 알기 어렵다.
2. 상호 유사도 최고점을 전부 영구 저장: 연결 수는 늘지만 동명 식당과 지점을 잘못 고정할 위험이 크다.
3. LLM으로 장소를 선택: 이름 변형 대응은 가능하지만 원본에 없는 공통 ID·주소를 복원하지 못하고 결과가 비결정적이다.
4. 엄격한 결정적 exact만 추가형 테이블에 저장하고 나머지는 후보로 유지: 커버리지는 제한되지만 판정 근거와 충돌을 감사할 수 있다.

## Decision

네 번째 안을 선택했다. `place_data_links`에 카카오 장소 ID, 대상 유형/ID, 확정 상태, 매칭 방법과 신호, 카카오 장소 스냅샷, 소스 버전, 최초·마지막 관측 시각을 저장한다.

관광 식당은 지점명이 존재하고 `상호+지점명`, 자치구가 유일하게 완전 일치할 때 `name-branch-district-exact`로 저장한다. 프랜차이즈는 카카오 음식점 상호가 정규화한 브랜드명/별칭으로 시작할 때 `brand-alias-exact`로 브랜드에 연결한다. 후보·동명·미연결은 양성 링크로 저장하지 않는다.

API와 UI는 `placeIdentity`와 `menuDataScope`를 분리한다. `seoul-tourism-exact`는 `historical-public`, `franchise-branch-exact`는 `brand-reference`로 반환하며 둘 다 `candidateMenuCount=0`을 유지한다.

## Trade-offs

- 정확 조건 때문에 지점명이 없는 다수 관광 식당은 자동 연결되지 않는다.
- 자치구와 지점명도 원천 상세 주소를 대체하지 못하므로 전체 데이터 정확률을 주장할 수 없다.
- 검색 POST에 영구 링크 조회와 소수 upsert가 추가되어 DB 왕복과 장애 면적이 늘었다.
- 브랜드 상호가 정확해도 해당 지점의 판매 메뉴·레시피·교차접촉은 알 수 없다.
- 한 관광 식당 대상은 하나의 카카오 장소에만 연결하도록 막아 중복 오연결을 줄였지만, 카카오 장소가 실제로 분리·통합되는 예외에는 수동 검토가 필요하다.

## User Contribution

사용자가 관광 데이터 식당과 프랜차이즈 지점을 카카오 장소에 정확히 연결해야 한다고 요구했고, 제품에서 “정확 메뉴 연결”과 “아닌 연결”의 차이를 명확히 보여주는 방향을 결정했다. 또한 설빙 검색이 되는데 기존 데이터와 연결되지 않는 실제 사례를 제시했다.

## AI Assistance

Codex는 기존 스키마·후보 SQL·설빙 적재 행·프랜차이즈 출처 범위를 조사하고, 정확 연결 정책, 추가형 migration, 충돌 방지 저장소, 추천 API 상태, 다국어 UI, dry-run/apply 점검 도구와 회귀 테스트를 구현했다. 출처가 없는 26개 브랜드와 모호한 관광 후보는 자동 확정하지 않았다.

## Implementation

- 스키마: [../../db/migrations/009_place_data_links.sql](../../db/migrations/009_place_data_links.sql)
- 정확 판정: [../../lib/place-data-link.ts](../../lib/place-data-link.ts)
- 링크 저장소: [../../lib/db/place-data-link-repository.ts](../../lib/db/place-data-link-repository.ts)
- 관광 조회·저장: [../../lib/db/seoul-tourism-restaurant-repository.ts](../../lib/db/seoul-tourism-restaurant-repository.ts)
- 프랜차이즈 지점 연결: [../../lib/franchise-place-link.ts](../../lib/franchise-place-link.ts)
- 추천 상태: [../../lib/restaurant-recommendation.ts](../../lib/restaurant-recommendation.ts)
- API 조합: [../../app/api/restaurants/recommend/route.ts](../../app/api/restaurants/recommend/route.ts)
- 사용자 표시: [../../components/NearbyRestaurantExplorer.tsx](../../components/NearbyRestaurantExplorer.tsx)
- 점검 도구: [../../scripts/db/link-kakao-place-data.ts](../../scripts/db/link-kakao-place-data.ts)
- 단위 테스트: [../../tests/place-data-link.test.ts](../../tests/place-data-link.test.ts), [../../tests/restaurant-recommendation.test.ts](../../tests/restaurant-recommendation.test.ts)
- DB 통합 테스트: [../../tests/postgresql-schema.test.ts](../../tests/postgresql-schema.test.ts)

## Verification

- `npm run check`: 164개 테스트 중 153 Passed, 11 Skipped, 0 Failed. Skipped는 기본 실행에서 DB 환경이 필요한 테스트다.
- `npm run db:test`: PostgreSQL 통합 테스트 14/14 Passed. 새 링크의 멱등 upsert, 동일 카카오 장소의 다른 대상 충돌 거부, 한 브랜드의 복수 지점을 검증했다.
- `npm run build`: Next.js 16.3.1 production build Passed.
- 라이브 설빙 추천 API: 강남역점은 `seoul-tourism-exact → 109123 → 공공 메뉴 93개`, 교대역점은 `seoul-tourism-exact → 107591 → 10개`, 데이터셋에 없는 양재역점은 `unlinked`였다.
- 위 두 exact 결과 모두 `evidence=public-menu-only`, `menuDataScope=historical-public`, `candidateMenuCount=0`이었다.
- 라이브 도미노피자 추천 API: 역삼점·서초점·논현점이 `franchise-branch-exact`, `menuDataScope=brand-reference`, `candidateMenuCount=0`으로 반환됐다.
- 승인된 4개 프랜차이즈의 현재 강남역 인근 검색 결과 12개 지점과 관광 exact 4개가 `place_data_links`에 저장됐다.
- 전체 데이터셋 장소 연결 정확률·재현율, 검색 지연 변화, 운영 부하 성능: Not measured.

## Result

설빙처럼 실제 공공 지점 데이터가 존재하는 카카오 장소는 다음 검색부터 저장된 대상 ID를 재사용한다. 데이터가 없는 지점과 동명 후보는 확정되지 않는다. UI는 정확 장소 연결을 파란색/보라색 상태로 구분하고 공공 메뉴 기준일·현재 판매 미확인, 브랜드 지점 판매 미확인을 함께 표시한다.

## Failed Attempts and Changes

- 처음 작성한 라이브 검증 one-liner는 TypeScript 모듈이 CommonJS 호환 default export로 로드되어 named import가 실패했다. 실제 export 형태를 확인한 뒤 default namespace로 호출하고 DB pool을 명시적으로 닫았다.
- 점검 스크립트의 top-level await는 현재 CJS 출력 설정에서 변환되지 않았다. `async main()`으로 감싸 해결했다.
- 현재 npm 실행 환경이 `--query`, `--dry-run` 플래그를 스크립트 표시에서 제거해 위치 인자 `설빙`, 선택 인자 `apply`도 지원하도록 변경했다.
- 하나의 큰 locale 패치는 압축된 일본어 JSON 문맥과 맞지 않았다. 기존 파일을 재포맷하지 않고 마지막 객체 키로 작은 패치를 적용해 사용자 변경을 보존했다.

## Remaining Risks

- 관광 데이터에 공통 ID·상세 주소·좌표가 없어 지점명이 없는 식당은 exact로 자동 연결할 수 없다.
- 공공 데이터 기준일 이후 폐업·이전·상호 변경·메뉴 변경 가능성이 있다.
- 카카오 장소 자체가 중복·통합되거나 브랜드명이 바뀌면 기존 링크를 수동 검토할 관리 기능이 필요하다.
- 현재 점검 도구는 명시한 검색어와 좌표 주변 결과만 처리한다. 32,250개 식당 전체를 연결한 배치가 아니다.
- 출처가 기록된 프랜차이즈도 4개뿐이며 지점별 판매 메뉴와 교차접촉은 계속 직원 확인이 필요하다.

## Retrospective

공통 식별자가 없는 데이터는 “가능성이 높음”을 저장하는 것이 아니라, 재현 가능한 exact와 후보를 데이터 모델에서 분리해야 했다. 장소 동일성을 개선해도 메뉴 최신성과 알레르기 근거가 자동으로 강해지지는 않으므로 두 축을 API·UI·테스트에서 독립적으로 유지한 것이 핵심이다.

## Follow-up

같은 날 전체 32,250개 식당을 집계한 뒤, 사용자가 충돌 약 2,000개를 자동 연결 범위에서 제외하고 유일 조합만 사용하기로 결정했다. 이에 지점이 없는 식당도 상호+자치구가 데이터셋에서 유일하면 `name-district-unique`로 연결하도록 정책을 확장했다. 원래 결정의 지점명 필수 조건은 [유일 상호·자치구 관광 식당 연결과 충돌 행 제외](2026-08-25-unique-tourism-name-district-links.md)에서 대체한다.
