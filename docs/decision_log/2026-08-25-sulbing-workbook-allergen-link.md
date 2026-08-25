# 설빙 공식 제공 워크북 알레르기표의 지점 연결과 최신성 경계

## Problem

카카오 `설빙` 검색은 서울관광재단의 지점별 메뉴명과 정확히 연결됐지만 관광 데이터에는 재료·알레르겐이 없어 `메뉴 확인·성분 미확인`으로 표시됐다. 사용자가 제공한 `K프랜차이즈_알레르기DB.xlsx`에는 설빙 메뉴별 알레르기 정보가 있었지만, 처음 구현에서는 파일 안에 공개 URL·발행일이 없다는 이유로 공식자료 여부까지 미확인으로 분류했다.

## Evidence

- 워크북 `설빙` 시트 범위는 `A1:H98`이며 헤더 1행과 메뉴 97행으로 구성된다.
- 97개 메뉴 모두 알레르기 원문이 있고, 76개는 표준 19종 매핑이 있으며 21개는 원문이 `-`로 기록돼 있다.
- `인절미설빙`은 원문과 표준 매핑 모두 `우유, 대두, 밀`이다.
- 워크북에는 설빙 자료의 공개 원본 URL과 공식 게시일이 기재돼 있지 않다.
- 사용자는 2026-08-25에 해당 파일이 공식자료라고 명시했다. 이는 제공자의 출처 확인이며, 공개 원본과의 독립 대조 결과는 아니다.
- 입력 파일 SHA-256은 `45ea403a3ca0a6636aead1b271748076d3f7acb101896dea60071eb4ecd91a9c`다.

## Goal

카카오 설빙 지점을 공식 제공 워크북의 알레르기 97개 메뉴에 연결하고, 공식자료 여부와 공개 URL·발행일·현재 지점 판매·최신성·교차접촉 여부를 서로 다른 사실로 표시한다.

## Requirements

- 카카오 음식점 상호가 설빙 브랜드 별칭으로 정확히 시작할 때만 연결한다.
- 관광 메뉴명보다 설빙 공식 제공 알레르기표를 우선 표시한다.
- 화면에 `설빙 공식 알레르기 정보(제공 파일 기준)`를 표시한다.
- 공개 원본 URL·공식 게시일이 파일에 없다는 사실을 보존한다.
- 지점 판매 여부, 레시피 최신성, 교차접촉은 계속 미확인으로 남긴다.
- 원문 `-`를 무알레르기 또는 안전으로 해석하지 않는다.

## Alternatives

1. 설빙 시트를 계속 제외: 출처 경계는 단순하지만 제공된 97개 알레르기 값을 활용하지 못한다.
2. 공식 URL이 없으므로 계속 비검증으로 표시: 독립 검증 경계는 강하지만 사용자가 밝힌 공식자료 출처를 화면에서 부정한다.
3. `공식 제공파일`을 별도 출처 유형으로 기록: 공식자료라는 사용자 확인을 반영하면서 공개 출처·최신성·지점 판매 여부는 따로 표시할 수 있다.

## Decision

처음에는 2번에 해당하는 `user-provided-workbook`·`brand-reference-unverified`를 사용했다. 사용자가 파일의 공식자료 여부를 명시한 뒤 이 결정을 대체해 3번을 선택했다.

설빙은 `official-provided-workbook` 출처 유형과 `official-brand` 근거 수준으로 적재한다. 이 유형은 `공식 URL`, `공식 캡처`와 함께 공식자료로 판정하되, 화면에는 제공 파일 기준임을 명시한다. 주변 검색에서는 카카오 지점과 브랜드가 정확히 연결돼도 현재 지점 판매 메뉴가 확인된 것은 아니므로 비충돌 메뉴를 확정 후보로 세지 않고 현장 확인을 유지한다.

## Trade-offs

- 사용자가 밝힌 공식자료 출처를 제품에 정확히 반영하지만, 공개 원본과의 독립 일치율은 측정하지 않았다.
- 모든 설빙 지점에 같은 브랜드 97개 메뉴를 연결하므로 개별 지점의 현재 판매 목록과 다를 수 있다.
- 원문 `-` 21개는 빈 매핑으로 유지하므로 해당 메뉴는 알레르겐 없음으로 판정되지 않는다.
- 공식자료라는 사실과 최신자료라는 사실을 분리해 표시 문구가 조금 길어진다.

## User Contribution

사용자가 워크북에 설빙 데이터가 있음을 지적하고 카카오 지점에 연결하도록 요구했다. 이후 해당 파일 자체가 공식자료라고 명시해, 기존의 `출처 미검증` 분류가 사용자 제공 출처 사실과 맞지 않음을 바로잡았다.

## AI Assistance

Codex는 워크북의 설빙 시트·97개 행·표준 매핑·파일 메타데이터를 검사하고, 최초에는 공개 URL 부재를 근거로 비검증 등급을 적용했다. 사용자 정정 후 공식 제공파일 유형, 근거 판정, 다국어 UI, 회귀 테스트, 데이터베이스 메타데이터와 문서를 수정했다.

## Implementation

- 구조화 카탈로그: [../../data/generated/franchise-allergen-catalog.json](../../data/generated/franchise-allergen-catalog.json)
- 출처 유형·근거 판정: [../../lib/types.ts](../../lib/types.ts), [../../lib/franchise-allergen-catalog.ts](../../lib/franchise-allergen-catalog.ts), [../../lib/evidence-policy.ts](../../lib/evidence-policy.ts)
- 추천 연결: [../../lib/franchise-place-link.ts](../../lib/franchise-place-link.ts), [../../lib/restaurant-recommendation.ts](../../lib/restaurant-recommendation.ts)
- 고객 화면: [../../components/NearbyRestaurantExplorer.tsx](../../components/NearbyRestaurantExplorer.tsx), [../../locales/ko.json](../../locales/ko.json)
- 회귀 테스트: [../../tests/franchise-allergen-catalog.test.ts](../../tests/franchise-allergen-catalog.test.ts), [../../tests/evidence-policy.test.ts](../../tests/evidence-policy.test.ts), [../../tests/restaurant-recommendation.test.ts](../../tests/restaurant-recommendation.test.ts)

## Verification

- 원본 검사: 설빙 메뉴 97개, 표준 알레르겐 매핑 76개, 원문 `-` 21개, 미지원 매핑 토큰 0개.
- 카탈로그: 5개 브랜드 369개 메뉴.
- 최초 비검증 구현: `npm run check` 170개 중 159 Passed, 11 Skipped, 0 Failed; `npm run db:test` 14/14 Passed; production build Passed.
- 공식 제공파일 정정 구현의 테스트·DB 동기화·라이브 화면 확인: Pending.
- 전국 설빙 지점 연결 정확률과 워크북의 공개 원자료 일치율: Not measured.

## Result

설빙 검색은 카카오 지점을 공식 제공 워크북의 알레르기 메뉴 97개와 연결한다. 공식자료임을 화면에서 인정하면서도 `제공 파일 기준`, 현재 지점 판매 여부, 레시피 최신성, 교차접촉 미확인을 함께 노출한다.

## Failed Attempts and Changes

- 처음에는 프로젝트의 4개 브랜드 카탈로그만 보고 설빙 알레르기 데이터가 없다고 판단했으나, 사용자가 원본 워크북을 제시해 설빙 시트 97개를 확인하고 진단을 수정했다.
- 파일에 공개 URL·게시일이 없다는 사실을 공식자료 여부와 동일시해 `출처 확인 필요`로 표시했다. 사용자가 공식자료라고 명시한 뒤 `공식 제공파일`이라는 별도 유형으로 정정했다.
- 초기 변환표에서 아황산류 내부 ID를 단수형으로 작성했지만 공식 taxonomy와 대조해 `sulfites`로 수정했다.

## Remaining Risks

- 설빙 공식 웹페이지·PDF URL과 공식 게시일은 제공 파일에 없어 공개 원본과의 독립 대조가 Pending이다.
- 제공표 97개가 모든 지점에서 현재 판매되는지, 레시피가 동일한지 확인되지 않았다.
- 원문 `-`는 자료상 미표시일 뿐 교차접촉이나 모든 성분의 부재를 증명하지 않는다.
- 워크북 내용의 전수 원본 대조 정확도와 메뉴 최신성은 Not measured다.

## Retrospective

`공식자료인가`, `공개 URL로 독립 검증했는가`, `현재 지점에서 판매하는가`, `최신 레시피인가`는 서로 다른 속성이다. 출처 유형을 분리하면 사용자가 제공한 사실을 지우지 않으면서 안전상 남아 있는 확인 항목도 정직하게 보여줄 수 있다.
