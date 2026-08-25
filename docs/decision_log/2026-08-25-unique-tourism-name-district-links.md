# 유일 상호·자치구 관광 식당 연결과 충돌 행 제외

## Problem

기존 관광 식당 exact 정책은 지점명을 필수로 요구했다. 이 때문에 카카오 `868식당`과 관광 데이터 `868식당`이 상호·강남구까지 유일하게 일치해도 후보로만 남았다. 사용자가 개별 식당을 계속 찾아 수동 연결하는 방식이 아니라 다른 관광 식당의 연결 상태도 전수 검증하도록 요구했다.

## Evidence

- 서울관광재단 적재 데이터는 식당 32,250개, 메뉴 873,117개다.
- 모든 식당에 자치구와 메뉴가 있으며 메뉴 0개 식당은 없었다.
- 지점명이 있는 식당은 12,100개다. 상호+지점+자치구가 유일한 행은 11,859개, 충돌 행은 241개다.
- 지점명이 없는 식당은 20,150개다. 전체 같은 상호·자치구 그룹까지 고려했을 때 유일한 행은 18,764개, 충돌 행은 1,386개다.
- 유일 조합은 합계 30,623개, 충돌은 1,627개다. 이는 데이터 내부 식별 가능성 집계이며 카카오 실장소 연결 완료율이 아니다.
- 변경 전 강남역 주변 8개 검색의 카카오 식당 89개 표본은 exact 8, suggested 6, ambiguous 27, unlinked 48이었다.

## Goal

지점명이 없어도 상호+자치구가 데이터셋에서 유일하면 검색 시 카카오 장소 ID에 연결하고, 동명·동지점 충돌 행은 잘못 연결하지 않는다.

## Requirements

- 지점이 있으면 정규화 상호+지점 전체와 자치구가 일치하고 해당 조합이 유일해야 한다.
- 지점이 없으면 정규화 상호와 자치구가 일치하고 같은 기본 상호·자치구 그룹이 하나뿐이어야 한다.
- 후보 SQL의 12개 제한 밖에 숨은 중복도 전역 peer count로 차단한다.
- 충돌 1,627개는 원본과 메뉴를 삭제하지 않고 자동 연결과 관광 메뉴 후보 표시에서 제외한다.
- 카카오 주소와 관광 데이터 자치구가 다르면 이름이 같아도 관광 메뉴 후보로 표시하지 않는다.
- 장소 연결은 2023 메뉴의 현재 판매·재료·알레르겐 확인으로 승격하지 않는다.

## Alternatives

1. 지점명 필수 유지: 오연결 위험은 낮지만 유일한 지점 없는 18,764개를 활용하지 못한다.
2. 모든 이름+자치구 일치를 연결: 범위는 넓지만 동명 식당을 잘못 연결한다.
3. 데이터셋 전체 유일성 count를 확인한 이름+자치구만 연결: 유일 행을 활용하면서 충돌 행을 제외할 수 있다.

## Decision

세 번째 안을 선택했다. `name-district-unique` 매칭 방법을 추가하고, 지점 없는 유일 상호+자치구를 exact로 저장한다. 지점 있는 행은 기존 `name-branch-district-exact`를 유지한다. 사용자의 “나머지 약 2,000개는 버리자”는 판단은 원본 삭제가 아니라 충돌 1,627개의 자동 연결·관광 후보 제외로 구현했다. 다른 자치구의 동명 식당도 후보에서 제외한다.

## Trade-offs

- 데이터 내부에서 유일해도 관광 데이터에 상세 주소·전화·좌표가 없어 2023년 식당과 현재 카카오 식당의 실세계 동일성을 독립 증명하지는 못한다.
- 검색된 카카오 장소만 연결되므로 30,623개가 즉시 모두 영구 링크되는 것은 아니다.
- 충돌 행과 다른 자치구의 동명 식당은 활용률보다 오연결 방지를 우선해 자동 연결하거나 관광 메뉴 후보로 노출하지 않는다.
- peer count 조회가 추가되지만 검색 이름 인덱스를 사용하도록 제한했다.

## User Contribution

사용자가 `868식당` 누락을 발견하고 다른 관광 식당도 전체 기준으로 검증하도록 요구했다. 집계 결과를 본 뒤 충돌 약 2,000개는 자동 연결 범위에서 제외하고 나머지 유일 식당을 활용하는 제품 판단을 내렸다.

## AI Assistance

Codex는 전체 데이터 유일성·충돌 수, 기존 링크 무결성, 실카카오 89개 표본을 측정했다. 유일성 peer count, 새 매칭 방법과 migration, 회귀 테스트, 실링크 저장과 문서화를 구현했다.

## Implementation

- exact 판정: [../../lib/place-data-link.ts](../../lib/place-data-link.ts)
- 후보 조회·peer count·영구 저장: [../../lib/db/seoul-tourism-restaurant-repository.ts](../../lib/db/seoul-tourism-restaurant-repository.ts)
- 매칭 신호: [../../lib/seoul-tourism-restaurant-match.ts](../../lib/seoul-tourism-restaurant-match.ts)
- DB 제약과 기존 링크 정정: [../../db/migrations/010_unique_name_district_place_links.sql](../../db/migrations/010_unique_name_district_place_links.sql)
- 회귀 테스트: [../../tests/place-data-link.test.ts](../../tests/place-data-link.test.ts), [../../tests/seoul-tourism-restaurant-match.test.ts](../../tests/seoul-tourism-restaurant-match.test.ts)

## Verification

- 단위·타입 검사: 175개 중 164 Passed, 11 Skipped, 0 Failed.
- DB 통합 검사: 16개 Passed, 0 Failed.
- PostgreSQL 통합 검사: 14/14 Passed.
- Next.js 16.3.1 production build: Passed.
- 같은 89개 실카카오 표본: exact 8→13, suggested 6→1, ambiguous 27→14, unlinked 48→61. exact 감소 없이 다른 자치구·충돌 후보 13개가 ambiguous에서 unlinked로 이동했다.
- 새 exact 예: 뉴욕김치찌개, 어글리, 아이해브어드림, 더플라잉팬 레드, 장꼬방.
- 충돌 회귀: 같은 이름+같은 자치구 2개와 후보 제한 밖 peer count 2는 후보에서 제외됐고, 카카오 주소와 자치구가 다른 동명 식당도 후보에 나타나지 않았다.
- 실제 API: `뉴욕김치찌개`는 `seoul-tourism-exact`, 강남의 `한마음식당`은 광진구 관광 행과 연결되지 않아 `unlinked`, 설빙 3개 지점은 `franchise-branch-exact`였다.
- 같은 89개 장소의 로컬 DB 매칭 1회 측정: 2,706ms→1,017ms. 정식 성능 벤치마크는 Not measured.
- 표본에서 확인된 exact 10개를 추가 저장해 실 관광 링크는 23개가 됐다.
- 최종 링크 무결성: 관광 링크 23개, 누락 대상 0, 메뉴 0개 대상 0, 자치구 불일치 0, 테스트용 비숫자 카카오 ID 0.

## Result

`868식당` 유형은 별도 수동 연결 없이도 이후 검색부터 유일 상호+자치구 규칙으로 exact가 된다. 충돌 행은 연결되지 않으며 원본 데이터는 향후 주소 자료 보강을 위해 남는다.

## Failed Attempts and Changes

- 전체 peer count의 full-name 비교에 기본 상호 인덱스 조건이 빠져 89개 매칭이 2,706ms 걸렸다. 같은 기본 상호 조건을 추가해 동일 표본 1,017ms로 줄였다.
- DB 통합 테스트가 새 exact 정책에서 테스트용 `kakao-1` 링크를 실제 DB에 저장했다. 테스트를 `persistExact:false`로 바꾸고 확인된 테스트 행 1개를 제거했다.
- 최초 저장된 지점 없는 exact 링크가 기존 `name-branch-district-exact` 방법으로 기록됐다. migration에서 `name-district-unique`를 추가하고 해당 신호를 가진 기존 5개를 정정했다.

## Remaining Risks

- 공개 데이터 기준일 이후 폐업·이전·상호 재사용 가능성이 있다.
- 30,623개는 자동 연결 가능 데이터 행 수이며 실제 카카오 링크 수나 정확률이 아니다.
- 전국 카카오 실장소 전수 대조와 오연결률은 Not measured다.
- fuzzy 상호와 지점명 생략·변경 사례는 계속 suggested 또는 ambiguous로 남는다.

## Retrospective

활용률을 높이기 위해 신뢰 기준을 없앨 필요는 없었다. 전체 데이터에서 유일성을 계산해 증거를 강화하고 충돌 집합을 명시적으로 제외하면, 지점명 없는 실데이터를 살리면서 오연결 경계를 유지할 수 있다.
