## Refactor Plan: 데이터 신뢰 계층 통합과 발표용 기능 완성

### Current State

현재 앱에는 메뉴판 촬영, Bedrock 메뉴 구조화, 재사용 음식 지식, 개인 알레르기·식이 판정, 카카오 주변 식당 검색, 서울관광재단 메뉴 후보, 프랜차이즈 공개 알레르기표, 직원 질문 카드, 여행자 현장 답변, 사장님 질문 왕복, PostgreSQL 저장과 AWS CDK/CI·CD 구조가 이미 구현돼 있다.

안전 경계도 여러 위치에서 개별적으로 지키고 있다.

- `lib/judge.ts`: 명시적 충돌은 `avoid`, 매장 검증 또는 출처가 있는 프랜차이즈 자료만 내부 `safe`로 올린다.
- `lib/restaurant-recommendation.ts`: 카카오 장소 ID가 자체 매장 DB와 정확히 일치할 때만 메뉴 수를 계산하고, 서울관광재단 매칭은 후보로만 표시한다.
- `lib/cuisine-risk.ts`: 카카오 업종만 있는 장소는 입장 전 확인 항목만 만든다.
- `lib/franchise-allergen-catalog.ts`: 출처가 기록된 4개 브랜드 272개 메뉴만 판정 가능한 공개표로 연결한다.
- `lib/place-reports.ts`: 여행자 답변은 최근 이력일 뿐 매장 검증이나 안전 판정으로 승격하지 않는다.

하지만 같은 의미가 `verifiedAt`, `provenance`, `linkStatus`, `coverage`, `dataStatus`, `localizationStatus`로 흩어져 있어 새로운 기능이 어느 수준까지 판정에 사용 가능한지 한눈에 감사하기 어렵다. 카카오 카테고리 기반 녹색 핀은 타입 이름이 `safe`가 아니더라도 사용자에게 안전 추천처럼 보일 여지가 있다. 메뉴 문화 가이드는 `LocalizedText`가 한·영만 보유해 일본어·중국어 UI에서도 영어로 폴백하며, 미국·일본·중국 사용자에게 익숙한 음식 비교를 별도 데이터로 관리하지 않는다. 실제 메뉴판 OCR 품질을 측정하는 재현 가능한 평가 도구와 프랜차이즈 공개표 변경 이력도 없다.

현재 작업 트리는 기존 사용자·메인 작업 변경이 매우 많은 상태다. 이 계획은 관련 파일의 현재 내용을 기준으로 작은 추가 패치만 적용하고, 무관한 변경을 정리하거나 되돌리지 않는다.

### Target State

- 모든 메뉴·식당 정보는 단일 `EvidenceLevel`과 정책 함수로 판정 가능 범위를 결정한다.
- 카카오 업종·공공 메뉴명·일반 레시피는 어떤 경로로도 조건상 후보로 승격되지 않는다.
- 명시적 충돌은 근거 수준과 무관하게 회피 신호를 낼 수 있지만, 비충돌 후보는 매장 검증 또는 판정 사용이 허용된 브랜드 공개표에서만 만든다.
- 주변 식당 UI는 `발견 신호`와 `식이 근거 수준`을 분리한다. 카테고리만 있는 장소에는 녹색을 사용하지 않고 확인 필요 또는 정보 부족으로 표시한다.
- 카카오에서 확실하게 감지한 프랜차이즈 지점에는 브랜드 공개표를 `지점 실제 판매 확인 전 브랜드 참고 메뉴`로 연결한다. 출처가 불충분한 브랜드는 브랜드 감지만 하고 판정 자료로 사용하지 않는다.
- 메뉴 출처는 발행처, URL/캡처 유형, 기준일, 확인일, 데이터 해시, 검수 상태와 변경 상태를 버전으로 남긴다.
- 문화 가이드는 한국어·영어·일본어·중국어 폴백 계약과 `US/JP/CN 익숙한 음식 기준` 비교 데이터를 지원한다. AI 초안과 사람 검수 상태를 구분하며 검수되지 않은 값을 검수 완료로 표시하지 않는다.
- 직원에게 보여 주는 질문은 한국어를 기준으로 유지하고, 여행자에게 보여 주는 의미 설명은 영어·일본어·중국어 고정 템플릿을 제공한다.
- 실제 메뉴판 사진과 정답 파일이 주어지면 메뉴명 정밀도·재현율·F1, 가격 정확도, 식당 단서 적중률, 지연시간을 동일 명령으로 산출하는 OCR 평가 도구를 제공한다. 실제 사진이 없으면 결과를 만들어내지 않고 `Pending`으로 남긴다.
- 발표 문서는 각 기능의 문제, 설계, 데이터 경계, 선택 기술, 선택 이유, 검증 방법, 남은 위험을 코드와 연결한다.
- 관광객 인기 점수와 행동 기반 학습 모델은 이번 핵심 구현에서 제외한다. 관광 인기도는 알레르기 적합도와 다른 축이며 현재 식당 단위 외국인 행동 정답 데이터가 없기 때문이다. 이후 `관광 편의성` 신호로 별도 추가할 수 있게 문서 계약만 남긴다.
- 예약·주문·결제, 업주 인증, 운영 관리자 화면은 범위에서 제외한다. 기존 `/partner`는 발표용 직원 질문 왕복 도구로 유지한다.

### Affected Files

| File | Change Type | Dependencies |
|------|-------------|--------------|
| `lib/types.ts` | modify | 공통 증거 수준, 다국어·지역 비교, 출처 버전 계약의 기준 |
| `lib/restaurant-types.ts` | modify | 주변 식당의 연결·근거 수준과 브랜드 카탈로그 상태 |
| `lib/evidence-policy.ts` | create | `judge`, 추천, UI가 공유하는 판정 가능 범위 정책 |
| `lib/judge.ts` | modify | 공통 정책으로 후보·확인·회피 결정 |
| `lib/restaurant-recommendation.ts` | modify | 정확 장소 DB, 브랜드 공개표, 공공 메뉴, 업종 전용 상태 분리 |
| `lib/cuisine-risk.ts` | modify | 업종 전용 신호에 긍정 후보 색을 주지 않는 계약 |
| `lib/franchise-allergen-catalog.ts` | modify | 브랜드 별칭 감지, 출처 상태, 지점 판매 미확인 경계 |
| `lib/menu-experience.ts` | modify | 4개 언어 폴백, 지역별 비교, 직원 질문 번역 계약 |
| `lib/store.ts` | modify | 출처 버전·변경 이력 저장 및 조회 |
| `db/migrations/007_evidence_source_versions.sql` | create | 출처 문서와 메뉴 변경 이력의 추가형 PostgreSQL 스키마 |
| `scripts/db/sync-franchise-allergens.ts` | modify | 해시 비교, 신규·변경·종료 상태 기록 |
| `components/CustomerApp.tsx` | modify | 메뉴 상세의 근거 수준과 지역별 비교 연결 |
| `components/AllergenEvidencePanel.tsx` | modify | 판정 근거와 참고 근거를 압축된 구조로 구분 |
| `components/NearbyRestaurantExplorer.tsx` | modify | 발견 정보와 식이 근거 분리, 카테고리 전용 녹색 제거 |
| `components/MenuCultureGuide.tsx` | modify | US/JP/CN 비교와 검수 상태 표시 |
| `components/StaffCommunicationCard.tsx` | modify | 일본어·중국어 여행자 설명과 고정 질문 템플릿 |
| `locales/ko.json` | modify | 새 근거·비교·변경 상태 UI 키 |
| `locales/en.json` | modify | 한국어와 동일한 키·보간 계약 |
| `locales/ja.json` | modify | 한국어와 동일한 키·보간 계약 |
| `locales/zh.json` | modify | 한국어와 동일한 키·보간 계약 |
| `data/cultural-comparisons.ts` | create | 대표 음식의 지역별 비교 초안과 검수 상태 |
| `data/evaluation/menu-ocr-manifest.example.json` | create | 실제 사진 평가 입력 계약 예시 |
| `lib/ocr-evaluation.ts` | create | 정규화 매칭과 지표 계산 순수 함수 |
| `scripts/evaluate-menu-ocr.ts` | create | 저장 결과 평가 및 선택적 실호출 실행기 |
| `tests/evidence-policy.test.ts` | create | 증거 수준별 허용 기능 매트릭스 |
| `tests/ocr-evaluation.test.ts` | create | 지표 계산 회귀 테스트 |
| `tests/judge.test.ts` | modify | 근거 없는 후보 승격 방지 |
| `tests/restaurant-recommendation.test.ts` | modify | 브랜드·공공·업종·미연결 상태 분리 |
| `tests/cuisine-risk.test.ts` | modify | 카테고리 전용 긍정 신호 금지 |
| `tests/franchise-allergen-catalog.test.ts` | modify | 별칭·출처·지점 경계 |
| `tests/menu-experience.test.ts` | modify | 4개 언어와 지역 비교 폴백 |
| `tests/i18n.test.ts` | modify | 새 키와 보간 동등성 |
| `tests/postgresql-schema.test.ts` | modify | 출처 버전·변경 이력 스키마 |
| `docs/requirements.md` | modify | 신뢰 매트릭스와 제외 범위 최신화 |
| `docs/api.md` | modify | 응답에 포함되는 근거·버전 계약 |
| `docs/presentation-architecture.md` | modify | 발표용 구조·ERD·기술 스택 근거 |
| `docs/presentation-feature-design.md` | create | 기능별 문제→설계→기술→이유→검증 연결표 |
| `docs/decision_log/2026-08-24-evidence-capability-policy.md` | create | 구현 후 실제 결과를 남길 결정 기록 |
| `docs/decision_log/README.md` | modify | 새 결정 기록 링크 |

### Execution Plan

#### Phase 0: Framework Contract and Baseline

- [ ] Step 0.1: 로컬 Next.js 16 문서의 Route Handler, Server/Client Component, caching, production checklist를 완독하고 현재 API 경계를 확인한다.
- [ ] Step 0.2: 관련 테스트의 현재 기준 결과, PostgreSQL 상태, `/api/health`, `/api/integrations/health`를 기록한다.
- [ ] Step 0.3: 대상 파일별 현재 diff를 확인해 기존 변경과 새 작업을 구분한다.
- [ ] Verify: 코드 수정 전 기준 상태와 이미 존재하는 실패를 문서에 기록한다.

#### Phase 1: Types and Evidence Capability Policy

- [ ] Step 1.1: `EvidenceLevel`을 `restaurant-verified`, `official-brand`, `brand-reference-unverified`, `public-menu-only`, `generic-dish-reference`, `category-only`, `unknown`으로 정의한다.
- [ ] Step 1.2: 각 수준에 대해 `canCompareKnownConflicts`, `canSuggestCandidate`, `canClaimBranchAvailability`, `requiresStaffConfirmation`을 반환하는 순수 정책 함수를 만든다.
- [ ] Step 1.3: 기존 `verifiedAt`, 프랜차이즈 `sourceType`, 서울관광 매칭, AI 스캔, 카카오 업종을 공통 수준으로 변환한다.
- [ ] Step 1.4: 기존 공개 API 타입에 증거 수준과 사용자용 제한 사유를 추가하되 기존 필드는 한 단계 동안 유지한다.
- [ ] Verify: `tests/evidence-policy.test.ts`에서 모든 수준의 허용 기능 매트릭스와 명시적 충돌 우선 규칙을 검사한다.

#### Phase 2: Judgement and Nearby Restaurant Integration

- [ ] Step 2.1: `judge.ts`가 출처 문자열을 직접 해석하지 않고 공통 정책을 사용하게 한다.
- [ ] Step 2.2: 카카오 장소를 자체 매장 ID 정확 일치, 출처 있는 브랜드 공개표, 출처 부족 브랜드 감지, 서울관광 메뉴 후보, 업종 전용으로 분리한다.
- [ ] Step 2.3: 브랜드 공개표는 지점 실제 판매 메뉴가 아니라는 필드를 유지하고, 메뉴별 충돌은 표시하되 지점 판매 여부와 교차접촉 확인을 요구한다.
- [ ] Step 2.4: 업종·공공 메뉴·일반 레시피만 있는 식당은 후보 수를 0으로 유지한다.
- [ ] Step 2.5: 주변 UI에서 녹색은 매장 검증 또는 판정 허용 브랜드 자료의 비충돌 후보에만 사용하고, 카테고리 전용은 회색/주황/빨강 확인 신호로 표시한다.
- [ ] Verify: `judge`, `restaurant-recommendation`, `cuisine-risk`, 프랜차이즈 관련 테스트를 실행하고, 다른 카카오 ID·동명 식당·출처 없는 브랜드가 후보로 올라가지 않는지 확인한다.

#### Phase 3: Source Versioning and Menu Change Management

- [ ] Step 3.1: 추가형 migration으로 출처 문서와 메뉴 소스 revision을 저장한다. 기존 `menus`와 JSON provenance는 호환성을 위해 유지한다.
- [ ] Step 3.2: 프랜차이즈 동기화가 원본 해시와 정규화 메뉴 해시를 비교해 `new`, `unchanged`, `changed`, `retired`를 기록하게 한다.
- [ ] Step 3.3: 최신 승인 revision만 판정에 사용하고, 출처 URL·기준일이 부족한 자료는 검수 대기 상태로 유지한다.
- [ ] Step 3.4: DB 상태/API에 최신 revision과 변경 요약을 노출하되 별도 운영 관리자 화면은 만들지 않는다.
- [ ] Verify: migration 멱등성, 동일 파일 재수입 무변경, 변경 파일 diff, 종료 메뉴 처리와 기존 메뉴 조회 회귀를 통합 테스트한다.

#### Phase 4: Country-aware Culture and JA/ZH Communication

- [ ] Step 4.1: `LocalizedText`에 일본어·중국어 선택 값을 추가하고 `ko → en → requested language fallback` 규칙을 명시한다.
- [ ] Step 4.2: 프로필에 국적이 아니라 사용자가 선택 가능한 `익숙한 음식 기준(US/JP/CN/Global)`을 추가하거나, 언어 기반 기본값과 변경 가능 설정을 제공한다.
- [ ] Step 4.3: 대표 음식 비교 데이터에 비슷한 음식, 비슷한 점, 핵심 차이, 한국식 먹는 법, 출처/검수 상태를 저장한다.
- [ ] Step 4.4: AI가 만든 초안은 `review-needed`, 사람이 확인한 행만 `reviewed`로 표시한다. 이번 구현에서 실제 원어민 검수를 수행하지 않은 데이터는 절대 `reviewed`로 만들지 않는다.
- [ ] Step 4.5: 직원에게 보여 주는 한국어 질문은 고정하고, 영어·일본어·중국어 여행자 설명과 복사 문장을 템플릿으로 제공한다.
- [ ] Verify: 4개 UI 언어, 3개 익숙한 음식 기준, 번역 누락 폴백, 검수 상태를 테스트하고 주요 메뉴 상세을 모바일에서 확인한다.

#### Phase 5: OCR Evaluation Harness

- [ ] Step 5.1: 사진 경로, 기대 메뉴명·가격·식당 단서, 촬영 조건을 기록하는 manifest 계약을 만든다.
- [ ] Step 5.2: 메뉴명 정규화, 중복 없는 최적 매칭, precision/recall/F1, 완전 일치율, 가격 정확도, 식당 단서 정확도, 지연시간 요약을 구현한다.
- [ ] Step 5.3: 기존 저장 OCR 결과를 비용 없이 평가하는 모드와, 명시적으로 선택했을 때만 Bedrock을 호출하는 모드를 분리한다.
- [ ] Step 5.4: 원본 사진이나 정답이 없으면 평가 결과 파일을 만들지 않고 필요한 입력을 안내한다.
- [ ] Verify: 합성 테스트 사례의 기대 지표를 단위 테스트로 고정하고, 실제 사진이 준비되면 동일 명령으로 측정 결과 JSON/Markdown을 생성한다.

#### Phase 6: Presentation Evidence and Technical Rationale

- [ ] Step 6.1: 기능별로 `사용자 문제 → 데이터 입력 → 핵심 로직 → 출력 → 안전 경계 → 사용 AWS/라이브러리 → 선택 이유 → 검증`을 한 문서에서 연결한다.
- [ ] Step 6.2: 발표 아키텍처와 ERD에 Evidence Policy, Source Revision, Brand Catalog Link, OCR Evaluation을 반영한다.
- [ ] Step 6.3: 관광 인기·행동 모델을 이번 구현에서 제외한 이유와, 향후 안전 점수와 분리된 발견 신호로 추가할 경계를 기록한다.
- [ ] Step 6.4: 관련 기존 결정 기록을 대체하지 않고 새 결정 기록에서 교차 링크한다.
- [ ] Verify: 문서의 모든 구현 링크가 실제 파일을 가리키고, 측정하지 않은 값은 `Pending` 또는 `Not measured`로 남아 있는지 확인한다.

#### Phase 7: Final Verification and Cleanup

- [ ] Step 7.1: 관련 단위 테스트와 PostgreSQL 통합 테스트를 먼저 실행한다.
- [ ] Step 7.2: 전체 TypeScript 검사, 전체 테스트, Next.js production build를 실행한다.
- [ ] Step 7.3: 390px 모바일에서 스캔 → 조건 판정 → 메뉴 상세 → 문화 비교 → 직원 질문, 주변 검색 → 근거 수준 → 현장 답변 흐름을 확인한다.
- [ ] Step 7.4: 로컬 PostgreSQL health와 메뉴젠·C002·WHO/IUIS 상태를 확인한다.
- [ ] Step 7.5: 무관한 기존 변경을 건드리지 않았는지 대상 파일 diff와 `git diff --check`로 확인한다.
- [ ] Verify: 아래 최종 명령의 실제 결과를 결정 기록과 인계 요약에 남긴다.

최종 검증 명령:

- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run db:migrate`
- `npm run db:sync:franchise`
- `npm run db:test`
- `npm run infra:check`
- `npm run infra:synth`
- `git diff --check`

### Rollback Plan

If something fails:

1. 현재 작업 트리에 사용자 변경이 많으므로 `git reset`, `git checkout --`, 전체 파일 덮어쓰기를 사용하지 않는다.
2. 공통 정책 도입은 기존 필드를 즉시 제거하지 않고 호환 필드를 유지한다. 호출부 문제가 생기면 새 정책 사용만 작은 역패치로 제거할 수 있게 한다.
3. DB 변경은 새 migration과 새 테이블만 추가한다. 기존 메뉴·질문·촬영·답변 테이블을 삭제하거나 컬럼 의미를 변경하지 않는다.
4. 프랜차이즈 동기화 전 현재 row count와 import 상태를 기록한다. 동기화 실패 시 기존 `menus.provenance` 조회 경로를 계속 사용할 수 있게 한다.
5. 문화 비교와 다국어 데이터는 기존 한·영 필드를 유지하는 선택적 확장으로 적용한다. 새 데이터가 불완전하면 기존 폴백 화면으로 돌아간다.
6. UI는 증거 수준 계산과 표현을 분리한다. 시각 회귀가 생기면 새 배지·색 매핑만 되돌리고 서버 판정 정책은 유지한다.

### Risks

- 현재 작업 트리가 매우 더러워 같은 파일에 다른 작업이 겹쳐 있다. 각 단계 전 대상 diff를 확인하고 작은 `apply_patch`만 사용한다.
- 30개 브랜드 워크북 중 출처 열이 있는 범위는 4개 브랜드 272개 메뉴다. 나머지 26개를 구조화하더라도 공식 자료로 승격하지 않으며, 출처 확보 전에는 판정에 사용하지 않는다.
- 브랜드 본사 공개표가 모든 지점의 현재 판매·조리·교차접촉을 보장하지 않는다. 브랜드 연결은 `공식 공개 범위`이고 지점 확인이 필요하다는 상태를 유지한다.
- 일본어·중국어 문장을 자동 구조 검사할 수는 있지만 전문 번역가·원어민의 의미 검수는 별도다. 검수 전 상태를 UI와 데이터에 남긴다.
- OCR 평가 도구만으로 정확도가 생기지 않는다. 사용자가 실제 사진과 정답을 제공해야 측정값을 발표할 수 있다.
- 관광객 인기 데이터는 지역·관광지 단위가 많고 식당별 알레르기 적합성을 증명하지 않는다. 이번 안전 추천 점수에 섞지 않는다.
- Evidence Policy 추가로 API 응답과 UI 분기가 늘어난다. 공통 정책 단위 테스트를 먼저 만들고 호출부를 순차 전환한다.
- 금요일 발표 일정 때문에 범위를 넓히면 핵심 검증이 약해질 수 있다. Phase 1~3과 6~7을 필수, Phase 4~5를 발표 가시성과 측정 근거를 위한 다음 우선순위로 고정한다.
