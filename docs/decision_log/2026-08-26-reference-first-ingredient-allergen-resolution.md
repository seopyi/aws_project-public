# 재료 알레르겐은 기준 데이터 우선 대체로 확정한다

- 날짜: 2026-08-26
- 상태: 적용

## 배경

메뉴판 스캔 경로에서 알레르겐이 AI 출력 그대로 판정에 들어가고 있었다.

`lib/scan.ts`의 `generatedIngredients()`는 모델이 반환한 `allergens` 배열을 받아 `SUPPORTED_ALLERGENS`
화이트리스트로 **유효한 ID인지만** 검사했다. "그 재료에 실제로 그 알레르겐이 있는가"는 확인하지 않았다.
그 값이 `menus.ingredients`에 저장되고 `lib/judge.ts`가 프로필과 직접 대조했다.

DB 대조 함수(`lookupStoredIngredientEvidence`, `menuGenIngredientAllergens`, `findIngredientKnowledge`,
`allergensMentionedIn`)는 `lib/allergen-engine.ts`에서만 호출됐다. 이건 `/api/allergens/analyze` 근거 패널
전용 경로라서, 근거 패널이 "메뉴젠 기준으로 이 재료에 대두가 있다"를 찾아내도 **판정을 바꾸지 못했다.**

즉 근거 표시와 판정 근거가 서로 다른 데이터를 보고 있었다.

## 결정

재료의 알레르겐은 저장·판정 전에 기준 데이터로 다시 확정한다. AI 값은 기준 데이터가 그 재료를
모를 때만 유지한다.

- 대체 자격이 있는 자료: 메뉴젠 표준 재료(`menugen_ingredients`), 메뉴젠 매핑 스냅샷
  (`ingredient_allergen_evidence`), 자체 Ingredient DB, 식약처 19종 명칭 매칭
- 대체 자격이 없는 보조 자료: 식약처 C002 가공제품 신고 사례. 신뢰도 0.42의 간접 근거라
  단독으로 재료를 확정하지 못하고, 권위 자료가 함께 있어도 검증 알레르겐으로 승격하지 않는다.
  C002 알레르겐은 `unverifiedAllergens`에 남아 직원 확인 질문만 만든다.
- 여러 자료가 같은 재료를 알면 **합집합**으로 확정한다. 한 자료의 누락이 다른 자료의 확인을
  지우지 않게 하기 위해서다.

## 미확인 주장을 버리지 않는 이유

순수 대체만 하면 AI가 맞게 잡은 알레르겐을 기준 데이터가 커버하지 못할 때 경고가 사라진다.
안전이 후퇴하는 방향이므로 허용하지 않는다.

기준 데이터가 확인하지 못한 AI 주장은 `Ingredient.unverifiedAllergens`에 남기고,
판정에서 `avoid`가 아니라 `ask`를 만든다. **단정은 기준 데이터만 할 수 있고, AI는 확인 요청까지만
할 수 있다**는 규칙을 코드로 고정한 것이다.

이 필드는 재해석 때 다시 후보로 들어간다. 스냅샷을 갱신(`npm run db:map:allergens`)한 뒤
같은 재료를 다시 분석하면 미확인 주장이 확정 상태로 승격된다.

## 메뉴젠 재료를 직접 조회하는 이유

`ingredient_allergen_evidence`에는 알레르겐이 있는 재료만 행으로 존재한다. 그래서 이 테이블만 보면
"재료가 DB에 있고 알레르겐이 없음"과 "DB가 모르는 재료"를 구분할 수 없다.

`lookupStoredMenuGenIngredients()`는 `menugen_ingredients`를 정규화명 정확 일치로 조회하므로
알레르겐이 0건인 재료도 행으로 돌아온다. 이 구분이 있어야 "확인했고 없음"을 근거로 말할 수 있다.

또한 `ingredient_allergen_evidence`는 배치가 만드는 파생 테이블이라, 새로 관찰한 재료명은 다음
`db:map:allergens` 실행 전까지 비어 있다. 원본 테이블을 함께 조회해 그 지연을 메운다.

## 우선순위

브랜드 공식 공개표 > 메뉴젠·기준 데이터 > AI 추정.

`enrichMenusWithFranchiseDisclosure`는 이 해석 이후에 실행되며 재료 목록 자체를 공식 자료로 교체한다.

## 영향 범위

- 추가: `lib/ingredient-allergen-resolution.ts`(순수 함수), `lib/ingredient-allergen-facts.ts`(DB 조회)
- 추가: `lookupStoredMenuGenIngredients()` in `lib/db/allergen-reference-repository.ts`
- 변경: `lib/types.ts`에 `allergenSource`, `allergenSourceDetail`, `unverifiedAllergens` 추가
- 변경: `lib/scan.ts` 파사드와 `lib/scan/*` 내부 모듈이 저장 전에 해석을 적용하고, 식단 제약 파생 로직을 공유 함수로 이동
- 변경: `lib/judge.ts`가 미확인 주장을 `ask`로 처리
- 검증: `tests/ingredient-allergen-resolution.test.ts`가 AI 단독 추정과 C002 보조 자료를 검증 목록에서 분리하는 계약을 포함

## 2026-08-27 재검증

- 전체 앱 검사: 221개 중 210 Passed, 선택적 PostgreSQL 통합 11개 Skipped, 0 Failed. TypeScript 검사도 통과했다.
- 실제 PostgreSQL 통합 검사: 16/16 Passed.
- 로컬 Docker 메뉴 분석 표본: HTTP 200, `clova-bedrock` 경로에서 메뉴 3개를 반환하고 관찰 기록을 저장했다.
- 모듈 책임 분리와 공개 파사드 유지 근거는 [2026-08-27 핵심 모듈 책임 경계](./2026-08-27-core-module-boundaries.md)에 기록했다.

## 한계

기준 데이터 커버리지가 곧 판정 품질이다. 커버리지 밖 재료는 `allergenSource: "ai-estimate"`로
표시되고 해당 메뉴는 `safe`가 될 수 없으므로, 사용자는 직원 확인 질문으로 넘어간다.
AI가 재료 자체를 잘못 뽑는 위험은 이 결정으로 해결되지 않는다. 그 방어선은 OCR 교차검증
(`parseMenuDocument`)과 근거 수준 정책이다.
