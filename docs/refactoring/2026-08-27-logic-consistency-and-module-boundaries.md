## Refactor Plan: 판정 정책 일치와 핵심 모듈 책임 분리

### Current State

프로젝트는 API 라우트, 도메인 판정, PostgreSQL 저장소가 큰 경계에서는 분리되어 있지만 다음 문제가 동시에 존재한다.

- 기준 데이터로 확인되지 않은 AI 알레르기 추정을 `ask`로 제한한다는 결정 기록과 달리 현재 구현·테스트는 `avoid`를 허용한다.
- 권위 자료가 하나라도 존재하면 낮은 신뢰도의 C002 자료까지 검증 알레르기 합집합에 들어갈 수 있다.
- 고객 UI가 저장된 식단 조건을 자동 삭제하지만 판정 로직·저장 형식·발표 시나리오는 식단 조건을 지원한다.
- `MenuItem.localizedDescriptions`는 즉시 응답에는 존재하지만 `menus` 테이블에 저장되지 않아 재조회 시 소실될 수 있다.
- 공개 API의 중첩 요청 검증과 사용자 화면으로 전달되는 다국어 데이터 경계가 일관되지 않다.
- `CustomerApp.tsx`, `NearbyRestaurantExplorer.tsx`, `lib/scan.ts`, `lib/db/runtime-repository.ts`에 변경 책임이 집중되어 있다.

현재 `main`, `origin/main`, `eatsok/seopyi`는 모두 `9127979`를 가리키며, 작업 트리에는 기존 staged/unstaged 변경과 새 파일이 함께 있다. 기존 변경은 삭제하거나 되돌리지 않고 보존한다.

### Target State

- AI 단독 추정은 `unverifiedAllergens`로 보존하고 판정은 `ask`까지만 허용한다.
- 검증 알레르기에는 대체 자격이 있는 권위 자료만 들어가고 C002는 보조 경고로만 유지한다.
- 식단 조건은 고객 UI에서 보존되어 판정·저장·발표 시나리오와 동일하게 동작한다.
- 메뉴 다국어 설명이 PostgreSQL에 왕복 저장되며 통합 테스트로 보장된다.
- API는 런타임에서 요청을 검증하고, 화면용 문자열은 앱 언어 경계에서 생성한다.
- 네 개의 복잡 파일은 기존 공개 함수·컴포넌트 계약을 유지하는 파사드 뒤에서 책임별 모듈로 분리된다.
- 타입 검사, 전체 단위 테스트, PostgreSQL 통합 테스트, Next.js 프로덕션 빌드가 통과한 결과만 `eatsok/seopyi`에 푸시한다.

### Affected Files

| File | Change Type | Dependencies |
|------|-------------|--------------|
| `lib/ingredient-allergen-resolution.ts` | modify | 판정 정책과 데이터 출처 우선순위 |
| `lib/judge.ts` | modify | `unverifiedAllergens`를 `ask`로 변환 |
| `lib/evidence-policy.ts` | modify | AI·일반 참고자료의 판정 권한 |
| `tests/ingredient-allergen-resolution.test.ts` | modify | 기준 자료와 AI 추정의 분리 계약 |
| `tests/judge.test.ts` | modify | AI 단독 추정이 `avoid`가 되지 않는 계약 |
| `components/CustomerApp.tsx` | modify | 식단 보존 및 화면 조율 책임 축소 |
| `components/hooks/useCustomerMenuAnalysis.ts` | create | 스캔·판정 네트워크 상태와 화면 조율 분리 |
| `components/NearbyRestaurantExplorer.tsx` | modify | 지도·검색·바텀시트 파사드 |
| `components/nearby/*` | create | Kakao 지도 어댑터, 검색 상태, 상세 UI 분리 |
| `lib/scan.ts` | modify | 기존 `analyzeMenu` 공개 계약을 유지하는 파사드 |
| `lib/scan/*` | create | OCR/Bedrock 구조화, 지식 생성, 알레르기 해석 분리 |
| `lib/db/runtime-repository.ts` | modify | 기존 저장소 API를 유지하는 파사드 |
| `lib/db/runtime/*` | create | 메뉴·스캔·질문·신고 저장소 분리 |
| `.gitignore` | modify | 루트 실행 산출물과 `lib/db/runtime/*` 소스 경계 분리 |
| `db/migrations/012_menu_localized_descriptions.sql` | create | `menus.localized_descriptions` 영속화 |
| `tests/postgresql-schema.test.ts` | modify | 다국어 설명 왕복 및 질문 답변 트랜잭션 |
| `app/api/judge/route.ts` | modify | 중첩 요청 런타임 검증 적용 |
| `lib/judge-request.ts` | create | 판정 요청 파서와 오류 계약 |
| `lib/restaurant-recommendation.ts` | modify | 화면 문장 대신 언어 중립 코드 반환 |
| `locales/ko.json`, `locales/en.json`, `locales/ja.json`, `locales/zh.json` | modify | 추천·출처 표시 번역 키 추가 |
| `docs/decision_log/2026-08-26-reference-first-ingredient-allergen-resolution.md` | modify | 실제 적용 결과와 검증 근거 일치 |
| `docs/decision_log/README.md` | modify | 새 구조 결정 기록 인덱스 |
| `docs/decision_log/2026-08-27-core-module-boundaries.md` | create | 검증 후 책임 분리 결정과 트레이드오프 기록 |

### Execution Plan

#### Phase 0: 브랜치와 변경분 보호

- [x] `eatsok/seopyi`를 fetch하고 기준 커밋이 현재 HEAD와 동일한지 재확인한다.
- [x] 기존 로컬 `seopyi` 추적 브랜치가 원격과 같은 기준 커밋인지 확인하고 작업 트리의 staged/unstaged 변경을 그대로 보존한다.
- [x] `git diff`, `git diff --cached`, untracked 목록을 기록하고 `output/` 및 임시 산출물은 커밋 대상에서 제외한다.
- [x] Verify: `git status --short --branch`에서 `seopyi...eatsok/seopyi`와 기존 변경분이 유지되는지 확인한다.

#### Phase 1: 판정 계약과 타입

- [x] AI 단독 알레르기는 `Ingredient.unverifiedAllergens`로 이동시키고 `allergenSource: "ai-estimate"`를 유지한다.
- [x] 권위 자료의 합집합과 C002 보조 자료를 별도로 계산해 C002가 검증 정보로 승격되지 않게 한다.
- [x] `judgeMenu`가 검증 알레르기 충돌만 `avoid`, 미확인 충돌은 `ask`로 처리하도록 고정한다.
- [x] `evidence-policy`의 capability가 결정 기록과 같은 판정 권한을 표현하도록 정리한다.
- [x] Verify: 관련 순수 함수 테스트와 `npm run typecheck`를 실행한다.

#### Phase 2: UI·DB·API 계약 일치

- [x] `CustomerApp`의 식단 자동 삭제 효과를 제거하고 프로필 저장·복원·판정까지 식단이 유지되는 테스트를 추가한다.
- [x] 012 마이그레이션으로 `menus.localized_descriptions jsonb`를 추가하고 저장·조회 매핑을 완성한다.
- [x] 다국어 설명의 insert/update/reload 왕복 PostgreSQL 통합 테스트를 추가한다.
- [x] 질문의 `false` 응답은 주장 재료를 새로 추가하지 않는다는 계약을 테스트하고, 기존 관찰 재료를 임의 삭제하지 않도록 출처 경계를 명시한다.
- [x] `/api/judge`에 중첩 Profile/Menu 런타임 파서를 적용하고 잘못된 입력이 일관된 4xx 코드가 되도록 한다.
- [x] 식당 추천의 `linkLabel`과 `menuSource`를 언어 중립 코드로 바꾸고 UI에서 locale 키로 표시한다.
- [x] Verify: API 오류 계약, 프로필 저장, 추천, DB 스키마 테스트를 실행한다.

#### Phase 3: 고객·주변 식당 UI 책임 분리

- [x] 저장된 Next.js 16.3.1 문서에서 Client Component와 상태 경계 지침을 확인한 뒤 변경한다.
- [x] `CustomerApp`의 스캔/판정/프로필/화면 전환 조율을 전용 훅 또는 컨트롤러로 이동하고 화면 컴포넌트는 렌더링 책임만 갖게 한다.
- [x] `NearbyRestaurantExplorer`에서 Kakao SDK·지도 overlay 수명주기, 위치/검색 상태, 바텀시트/상세 UI를 분리한다.
- [x] 기존 props와 사용자 흐름은 유지하고 새 전역 상태 라이브러리는 추가하지 않는다.
- [x] Verify: 디자인 계약 테스트, 타입 검사, 로컬 렌더링 스모크 테스트를 실행한다.

#### Phase 4: 스캔·DB 서버 모듈 책임 분리

- [x] `lib/scan.ts`의 공개 `analyzeMenu` 계약은 유지하면서 OCR 정규화, Bedrock 구조화, 지식 보강, 알레르기 해석을 내부 모듈로 이동한다.
- [x] Bedrock/CLOVA/DB 의존성을 어댑터 인자로 주입할 수 있게 해 전체 파이프라인을 외부 호출 없이 테스트할 수 있도록 한다.
- [x] `runtime-repository.ts`의 공개 함수는 유지하면서 메뉴, 스캔, 질문, 신고 저장소를 내부 파일로 이동한다.
- [x] 트랜잭션과 advisory lock 경계는 호출 순서가 아니라 도메인 작업 단위 기준으로 유지한다.
- [x] Verify: 스캔 파서·가드레일·지식 테스트와 PostgreSQL 통합 테스트를 실행한다.

#### Phase 5: 문서·전체 검증·푸시

- [x] 실제 구현과 테스트 결과를 기준으로 기존 알레르기 결정 기록을 갱신한다.
- [x] 책임 분리의 이유, 유지한 파사드, 대안과 트레이드오프를 새 Decision Log에 기록하고 인덱스에 연결한다.
- [x] `npm run check`, `npm run db:test`, `npm run build`, `npm run infra:check`를 순서대로 실행한다.
- [x] 실패하거나 건너뛴 검증이 있으면 원인과 미검증 범위를 기록하고 성공으로 주장하지 않는다.
- [x] `output/` 등 임시 산출물을 제외하고 의도한 파일만 검토·커밋한다.
- [ ] 원격 변경을 다시 fetch한 뒤 fast-forward 가능 여부를 확인하고 `eatsok/seopyi`에 푸시한다.
- [ ] Verify: 원격 `eatsok/seopyi` 커밋 SHA와 로컬 HEAD가 같은지 확인한다.

### Rollback Plan

If something fails:

1. 기존 작업 트리는 절대 reset/checkout으로 되돌리지 않는다. 단계별 변경은 파일 단위 diff로 식별한다.
2. 각 단계는 독립 커밋으로 남겨 문제가 생긴 단계만 후속 revert 커밋으로 복구할 수 있게 한다.
3. DB 마이그레이션은 기존 컬럼을 수정하지 않고 012 신규 컬럼만 추가한다. 배포 전 실패하면 마이그레이션 적용을 중단하고 애플리케이션의 optional 필드 fallback을 유지한다.
4. 원격이 앞서 있으면 강제 푸시하지 않는다. fetch 후 재검증하고 충돌 내용을 보고한다.

### Risks

- 현재 작업 트리에 다른 작업의 staged/unstaged 변경이 섞여 있어 커밋 경계가 흐려질 수 있다. 파일별 diff 검토와 임시 산출물 제외로 완화한다.
- AI 추정의 `avoid`를 `ask`로 낮추면 경고 수가 줄어든 것처럼 보일 수 있다. 이는 성능 개선이 아니라 책임 경계 복원이며 정책 계약 테스트로 검증한다.
- `menus` 스키마 변경은 PostgreSQL이 없는 환경에서 단위 테스트만으로 검증할 수 없다. DB 통합 테스트가 실행되지 않으면 미검증으로 명시한다.
- 큰 파일 분리 과정에서 React 상태 순서나 트랜잭션 경계가 변할 수 있다. 기존 공개 계약을 파사드로 유지하고 단계별 테스트를 통과시킨다.
- 원격 `eatsok/seopyi`가 작업 중 변경되면 push가 거절될 수 있다. force push 없이 fetch와 충돌 해결 절차를 따른다.
