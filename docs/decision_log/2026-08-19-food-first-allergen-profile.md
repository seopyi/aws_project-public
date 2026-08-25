# WHO/IUIS 코드를 실제 식품 중심 프로필로 재구성

> 2026-08-21: 전문 단백질을 사용자 프로필에 저장하는 부분은 [로그인 없는 세션 우선 최소 프로필과 POST 주변 검색](2026-08-21-session-first-minimal-profile.md)으로 대체됐다. 실제 식품 단위 선택은 유지한다.

> 2026-08-19 후속 확장: 이 기록의 37종 카탈로그는 최초 결정 당시 결과다. 이후 `주요 식품`의 난류·유제품·생선·갑각류·육류·오징어·조개류를 실제 재료 단위로 추가해 현재 카탈로그는 81종·219개 단백질·314개 아이소알레르겐이다. 후속 결정과 검증은 [메뉴젠 주 근거와 WHO/IUIS 상세 분리](./2026-08-19-menugen-who-iuis-evidence.md)에 이어 기록했다.

## Problem

기존 프로필은 식약처 19종을 먼저 고른 뒤 `Jug r 1` 같은 WHO/IUIS 단백질 코드를 펼쳤다. 이 구조는 호두 코드의 의미를 모르는 일반 사용자에게 어렵고, 아몬드·캐슈·피스타치오처럼 19종 밖의 실제 알레르기 식품을 독립적으로 선택할 수 없었다. 식약처 19종에 포함된 잣도 평면 목록 안에서 찾기 어려웠다.

## Evidence

- 사용자 제공 WHO/IUIS joint table은 1,638행이다.
- `Exposure=1` 레코드에서 `Korean pine / Stone pine / Yunnan pine`과 `Pin k 2 / Pin p 1 / Pin y 2`를 확인했다.
- 같은 데이터에서 아몬드 7개, 캐슈 3개, 피스타치오 5개, 헤이즐넛 9개 단백질을 각각 독립된 식품 원천으로 확인했다.
- 사용자 화면용 정의를 적용한 생성 결과는 실제 식품 37종, 단백질 177개, 아이소알레르겐 270개다.
- 변경 전 자동 테스트 28개, 변경 후 자동 테스트 35개로 안전 경계 회귀를 추가했다.

## Goal

일반 사용자는 자신이 피해야 하는 실제 식품을 한국어 이름으로 먼저 고르고, 검사결과에 표준 단백질명이 있는 사용자만 그 식품 안에서 WHO/IUIS 상세를 추가하도록 한다.

## Requirements

- 잣·아몬드·캐슈넛·피스타치오 등을 서로 다른 식품으로 선택할 수 있어야 한다.
- 잣처럼 공식 19종인 식품은 기존 판정과 자동 연결해야 한다.
- 19종 밖의 식품을 땅콩이나 호두로 억지 매핑하지 않는다.
- 확장 식품의 실제 메뉴 원재료 범위가 없으면 안전 후보로 단정하지 않는다.
- 식품과 선택 단백질을 기존 프로필과 함께 기기 로컬에 4일 저장한다.
- WHO/IUIS 연구 정보는 상세 설명이며 음식에 해당 재료가 들어갔다는 근거로 사용하지 않는다.

## Alternatives

1. 기존 19종 아래에 모든 견과 코드를 추가: 화면 수정은 작지만 아몬드를 호두로 취급하는 잘못된 의미가 생긴다.
2. WHO/IUIS 단백질 코드만 검색하게 유지: 데이터는 상세하지만 사용자가 자신의 식품을 찾기 어렵다.
3. 실제 식품 ID를 새 프로필 축으로 추가하고, 공식 19종 매핑과 단백질 상세를 선택적으로 연결한다.

## Decision

세 번째 안을 선택했다. 프로필에 `foodAllergens`와 `foodProteins`를 추가했다. 사용자가 제공한 CSV를 재현 가능한 import script로 축약해 식품 원천 카탈로그를 만들고, UI를 `식품군 → 실제 식품 → WHO/IUIS 단백질 → 세부 변이` 순서로 바꿨다.

공식 19종 매핑이 있는 잣·땅콩·대두·밀·호두 등은 기존 `allergies`도 함께 적용한다. 아몬드·캐슈 같은 확장 식품은 고유 ID를 보존한다. 메뉴/재료 DB가 해당 고유 ID를 명시하면 정확히 충돌시키며, 세부 범위가 없으면 검증된 메뉴라도 `확인 필요` 또는 추천의 `정보 부족`으로 낮춘다.

## Trade-offs

- 37종은 원본의 모든 생물학적 allergen source가 아니라 현재 음식 선택에 의미 있는 섭취 식품을 선별한 목록이다.
- 공식 19종 밖의 식품은 실제 식당 메뉴 DB가 세부 원재료를 제공해야 후보 수를 계산할 수 있어 초기에는 정보 부족이 늘어난다.
- 같은 생물 종에서 식품 부위가 다른 난류/닭고기, 우유/쇠고기는 기존 공식 항목을 유지해 원천 종만으로 합치지 않았다.
- WHO/IUIS 단백질 선택은 개인 진단이나 반응 확률을 뜻하지 않는다.

## User Contribution

사용자가 `Jug r 1` 같은 코드가 아니라 잣을 포함한 구체적 식품명으로 선택해야 한다는 UX 요구와 실제 WHO/IUIS joint table을 제공했다.

## AI Assistance

AI가 CSV 식품 노출 항목을 분석하고, 사용자용 식품 정의·생성 스크립트·API·프로필 저장·판정·추천·모바일 UI·테스트를 구현했다.

## Implementation

- 식품 정의: [../../data/food-allergen-source-definitions.ts](../../data/food-allergen-source-definitions.ts)
- CSV import: [../../scripts/import-who-iuis-food-sources.ts](../../scripts/import-who-iuis-food-sources.ts)
- 생성 카탈로그: [../../data/generated/who-iuis-food-sources.json](../../data/generated/who-iuis-food-sources.json)
- 식품 선택 UI: [../../components/FoodAllergenPicker.tsx](../../components/FoodAllergenPicker.tsx)
- 프로필 저장: [../../lib/profile-storage.ts](../../lib/profile-storage.ts)
- 메뉴 판정: [../../lib/judge.ts](../../lib/judge.ts)
- 주변 추천: [../../lib/restaurant-recommendation.ts](../../lib/restaurant-recommendation.ts)

## Verification

- TypeScript 검사: Passed.
- 자동 테스트: Passed, 35/35.
- 잣 3개 단백질, 확장 견과 독립성, 4일 저장, 부모 공식 19종 복원, 세부 식품 미확인 시 safe 차단, 정확 식품 충돌, 주변 추천 정보 부족을 테스트했다.
- Next.js production build: Passed.
- Docker 이미지 재빌드와 컨테이너 healthcheck: Passed.
- 카탈로그 API: 실제 식품 37종, 단백질 177개, 잣 단백질 `Pin k 2 / Pin p 1 / Pin y 2` 반환을 관찰했다.
- 모바일 브라우저: 견과·씨앗 14종, 잣 첫 노출, 잣 상세 3개와 그 외 공식 항목을 확인했다. 콘솔 warning/error 0건.

## Result

사용자는 이제 잣·아몬드·캐슈 같은 실제 식품을 먼저 선택한다. WHO/IUIS 코드는 식품 카드 안의 전문가용 상세로 내려갔고, 메뉴 DB의 세부 범위가 부족할 때 안전 후보를 만들지 않는 경계가 추가됐다.

## Remaining Risks

- 최초 목록은 37종이었고 해산물 종별·육류 재료는 후속 확장 대상이었다. 현재는 주요 식품 세부 재료를 포함한 81종으로 확장됐으며, 추가 채소와 식당별 실제 원재료 확보는 계속 필요하다.
- 실제 식당의 상세 식품 원재료 데이터 확보와 카카오 식당 ID 연결률은 아직 측정되지 않았다.
- 의료 전문가 검토, 실제 사용자 이해도, 알레르기 안전성은 Not measured.
