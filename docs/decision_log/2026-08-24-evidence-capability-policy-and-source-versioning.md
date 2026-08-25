# 2026-08-24 · 데이터 근거별 판정 가능 범위와 메뉴 원천 버전 관리

## Problem

메뉴 스캔, 주변 식당, 프랜차이즈 공개표가 서로 다른 규칙으로 `후보/확인/회피`를 만들고 있었다. 카카오 카테고리만 사용한 화면도 초록색 “먹을 가능성 높음”으로 보일 수 있었고, 공식 브랜드 자료는 지점 판매 여부를 확인하지 않았는데도 매장 메뉴처럼 오해될 여지가 있었다. 프랜차이즈 원천을 다시 적재할 때 메뉴 변경·종료를 구분하는 이력도 없었다.

## Evidence

- 기존 `judgeMenu`는 `verifiedAt` 또는 출처가 확인된 프랜차이즈 공개표를 비충돌 후보로 만들었지만, 이 정책이 주변 식당 추천과 공통 타입으로 표현되지 않았다.
- 기존 주변 추천은 exact Kakao place id 메뉴 DB, 서울관광재단 후보, 미연결을 구분했지만 근거 수준 자체를 응답하지 않았다.
- 카카오 카테고리 스크리닝은 코드상 `safe`를 만들지 않았지만 `few-checks`를 초록색과 “먹을 가능성 높음”으로 표시했다.
- 프랜차이즈 원본 30개 시트·3,082개 메뉴 행 중 출처 열을 확보한 범위는 4개 브랜드·272개 메뉴였다. 이 중 공식 URL·공식 캡처와 사용자 제공 이미지를 구분할 수 있었다.
- 변경 전 핵심 단위 테스트는 44개 중 39개 통과·5개 DB 미설정 skip·실패 0이었다.

## Goal

데이터가 불완전해도 기능을 삭제하지 않고, 각 데이터가 허용하는 주장만 코드로 제한한다. 같은 정책을 스캔 판정·주변 식당·화면 표현에서 재사용하고, 프랜차이즈 메뉴 원천 변경을 재현 가능한 이력으로 남긴다.

## Requirements

- 매장 확인 또는 적용 가능한 공식 브랜드 공개표만 비충돌 후보를 만들 수 있어야 한다.
- 공공 메뉴명·일반 음식 지식·카테고리만으로는 후보를 만들 수 없어야 한다.
- 공식 브랜드 공개표도 현재 지점 판매 여부와 교차접촉을 주장할 수 없어야 한다.
- 여행자 현장 답변과 출처 미검증 브랜드 자료는 매장 확인으로 승격하지 않아야 한다.
- 카테고리 일반 정보는 초록색을 사용하지 않아야 한다.
- 원천 동기화는 신규·변경·유지·종료를 구분하고 동일 입력 재실행이 중복 이력을 만들지 않아야 한다.
- 실제 메뉴판 정확도는 사진과 정답이 없으면 수치로 주장하지 않아야 한다.

## Alternatives

1. **모든 근거를 0~100 신뢰 점수로 합산**: 화면은 단순하지만 공식 여부·지점 연결·재료 범위처럼 성격이 다른 한계를 하나의 정확도로 오해시킬 수 있어 제외했다.
2. **실제 매장 메뉴가 없는 기능을 모두 삭제**: 과장 위험은 줄지만 식당 탐색·질문 카드·공공 메뉴 번역 등 불완전한 데이터에서도 유효한 보조 기능까지 잃어 제외했다.
3. **프랜차이즈 원천 동기화 때 현재 행만 upsert**: 구현은 단순하지만 메뉴 삭제·변경과 동기화 재실행을 감사할 수 없어 제외했다.
4. **여행자 답변을 누적 신뢰도로 승격**: 최신성·응답자·질문 해석을 검증할 수 없어 매장 확인의 대체 수단으로 사용하지 않았다.

## Decision

`restaurant-verified`, `official-brand`, `brand-reference-unverified`, `public-menu-only`, `generic-dish-reference`, `category-only`, `unknown`의 일곱 수준을 정의했다. 각 수준은 `canCompareKnownConflicts`, `canSuggestCandidate`, `canClaimBranchAvailability`, `requiresStaffConfirmation`, `conflictScope` 기능을 가진다.

판정 코드는 근거 이름 자체가 아니라 이 기능을 확인한다. 지도 카테고리만 있는 `few-checks`는 회색 참고 상태로 내렸다. 실제 Kakao 지점 상호가 출처를 확보한 브랜드와 일치하면 공개표를 참고 연결하지만 `candidateMenuCount=0`을 유지한다.

프랜차이즈 원천에는 SHA-256 digest 기반 변경 추적을 추가했다. PostgreSQL 트랜잭션과 advisory lock 안에서 실행별 요약, 메뉴별 현재 snapshot, 실행별 변경 유형을 기록한다. 동일한 `source_version + source_digest`는 기존 실행을 재사용한다.

## Trade-offs

- 숫자 신뢰 점수보다 설명은 길지만, 허용 기능이 명시되어 안전 경계를 테스트하기 쉽다.
- 공식 브랜드 비충돌 후보는 촬영 메뉴처럼 판매 사실이 관찰된 흐름에서만 유효하다. 주변 식당 목록에서는 보수적으로 후보를 만들지 않아 추천 수가 적다.
- 메뉴별 변경 행을 저장해 데이터가 증가하고 272개 단위 동기화에서 쿼리 수가 많다. 현재 발표 규모에는 충분하지만 대규모 원천은 bulk upsert가 필요하다.
- 카카오 상호 브랜드 매칭은 명시한 별칭 exact-normalized 규칙에 의존하므로 새로운 표기 변형은 별칭 검수 대상이다.

## User Contribution

사용자는 100%가 아닌 알레르기 판정의 의미, 식당 데이터가 없는데 추천을 보여주는 문제, 기능을 전부 삭제하면 프로젝트 가치가 사라지는 문제를 제기했다. 또한 실제 지점·프랜차이즈 메뉴 연결, 일본어·중국어 문화 설명과 직원 질문 카드, 실제 사진 OCR 측정, 메뉴 변경 관리를 발표 범위로 선택하고 예약·결제·업주 인증·관리자 화면은 제외하기로 판단했다.

## AI Assistance

AI는 기존 판정·추천·프랜차이즈·카테고리·DB migration·테스트를 조사하고, 근거 기능 행렬·원천 digest 변경 모델·테스트·발표 문서를 설계하고 구현했다. 국가별 비교 문구와 일본어·중국어 질문 초안도 생성했으므로 운영 사용 전 원어민 또는 도메인 검수가 필요하다.

## Implementation

- 공통 근거 정책: [`lib/evidence-policy.ts`](../../lib/evidence-policy.ts), [`lib/types.ts`](../../lib/types.ts)
- 스캔 메뉴 판정: [`lib/judge.ts`](../../lib/judge.ts)
- 주변 식당과 실제 브랜드 연결: [`lib/restaurant-recommendation.ts`](../../lib/restaurant-recommendation.ts), [`lib/franchise-allergen-catalog.ts`](../../lib/franchise-allergen-catalog.ts)
- 근거 수준 UI와 카테고리 색상: [`components/AllergenEvidencePanel.tsx`](../../components/AllergenEvidencePanel.tsx), [`components/NearbyRestaurantExplorer.tsx`](../../components/NearbyRestaurantExplorer.tsx), [`app/customer-theme.css`](../../app/customer-theme.css)
- 메뉴 원천 버전: [`007_menu_source_versions.sql`](../../db/migrations/007_menu_source_versions.sql), [`lib/menu-source-versioning.ts`](../../lib/menu-source-versioning.ts), [`lib/db/runtime-repository.ts`](../../lib/db/runtime-repository.ts)
- 다국어 문화 비교와 질문: [`lib/menu-experience.ts`](../../lib/menu-experience.ts), [`data/seed.ts`](../../data/seed.ts), [`components/StaffCommunicationCard.tsx`](../../components/StaffCommunicationCard.tsx)
- OCR 평가: [`lib/ocr-evaluation.ts`](../../lib/ocr-evaluation.ts), [`scripts/evaluate-ocr.ts`](../../scripts/evaluate-ocr.ts)

## Verification

- TypeScript 검사: 통과.
- 근거 정책, 판정, 주변 추천, 프랜차이즈, 카테고리, 메뉴 설명, i18n, 원천 변경 diff, OCR 평가 단위 테스트: 통과.
- `007_menu_source_versions.sql`: 로컬 PostgreSQL 16.15에 실제 적용.
- 최초 프랜차이즈 동기화: 신규 272·변경 0·유지 0·종료 0 기록.
- 동일 원천 재실행: 동일 버전·digest 재사용, 중복 변경 이력 미생성 확인.
- PostgreSQL API·스키마·트랜잭션 통합 테스트: 12/12 통과.
- 전체 테스트: 149개 중 139개 통과, DB·라이브 환경 전용 10개 skip, 실패 0.
- Next.js 16.3.1 프로덕션 build: 통과(정적 4개·동적 API route 22개 생성).
- AWS CDK 인프라 검사: 애플리케이션 스택·GitHub OIDC CI/CD 스택 테스트 2/2 통과.
- AWS CDK synth: `EatSafeApplicationStack`, `EatSafeCicdStack` 합성 통과.
- `git diff --check`: 공백 오류 없음. Windows 줄바꿈 변환 경고만 확인.
- 실제 메뉴판 OCR 정확도: Not measured. 실제 사진·정답 manifest가 필요하다.
- 실제 AWS 계정 배포와 부하·비용: Pending. 이 작업 범위에서는 수행하지 않았다.

## Result

스캔·지도·프랜차이즈가 같은 근거 정책을 사용하게 되었고, 화면에서 데이터 근거와 한계를 확인할 수 있다. 카테고리 일반 정보는 초록 후보처럼 보이지 않으며, 실제 Kakao 브랜드 지점에 공개표를 연결해도 지점 판매 메뉴를 확정하지 않는다. 프랜차이즈 원천은 변경 이력을 보존하고 재실행이 멱등하다.

## Failed Attempts and Changes

- 다국어 JSON이 한 줄로 압축된 구간 때문에 한 번의 큰 patch가 문맥 불일치로 실패했다. 파일 전체를 재포맷하지 않고 키를 작은 patch로 나누어 추가해 사용자 변경과 diff 범위를 보존했다.
- 카테고리 위험 규칙에 새로운 “초록 후보” 상태를 섞는 방안을 검토했지만, 카테고리 스크리닝과 메뉴 근거 판정을 다시 혼합하므로 회색 참고 상태로만 변경했다.

## Remaining Risks

- 4개 브랜드·272개 메뉴 밖의 프랜차이즈는 출처가 없어 지원하지 않는다.
- 국가별 비교 문구와 일본어·중국어 질문은 코드 검수만 완료됐고 원어민·알레르기 전문가 검수는 Pending이다.
- 프랜차이즈 공식표의 지원 알레르겐 범위와 “표기 없음” 의미는 브랜드별로 다를 수 있다.
- 실제 사진 OCR 정확도·지연·Bedrock 비용은 측정되지 않았다.
- 주변 실제 Kakao 결과가 브랜드 별칭과 얼마나 자주 연결되는지는 측정되지 않았다.
- C002 최근 전체 동기화는 외부 서비스 제한 시간 503으로 실패 기록이 남아 있다.

## Retrospective

불완전한 데이터를 없애는 대신 데이터별 판정 가능 범위를 코드로 제한하자 기능과 안전 경계를 함께 보존할 수 있었다. 이후 새 데이터 소스를 붙일 때도 정확도 점수를 임의로 추가하기보다, 어느 근거 수준에 속하고 어떤 기능을 허용할지부터 결정하는 방식이 적합하다.

## 2026-08-25 후속 결정: 사진 AI와 알레르기 판정의 완전 분리

### Problem and Evidence

기존 스캔은 첫 Bedrock 호출에서 메뉴명·가격만 읽었지만, 두 번째 일반 음식 지식 생성에서 대표 재료를 만들고 이를 촬영 메뉴의 `ingredients`에 복사할 수 있었다. 또한 `generic-dish-reference`가 `canCompareKnownConflicts=true`여서 AI 또는 일반 음식 지식의 재료가 개인 알레르기 `avoid`와 상세 근거 분석으로 이어질 수 있었다. 이는 “실제 데이터가 정확히 연결된 경우만 판정한다”는 제품 경계와 맞지 않았다.

### Decision

- 사진 AI는 메뉴명·가격·사진에 실제로 보이는 매장 단서만 추출한다.
- 일반 음식 지식은 번역·설명·매운맛·문화 가이드에만 사용하고 재료·알레르겐은 생성하거나 촬영 메뉴에 복사하지 않는다.
- `generic-dish-reference`는 `canCompareKnownConflicts=false`이며 화면에는 `성분 미확인`으로 표시한다.
- 판정 엔진은 근거 기능이 충돌 비교를 허용할 때만 재료·알레르기·식이 충돌을 계산한다.
- 상세 화면도 비교가 허용되지 않은 메뉴에는 알레르겐 분석 API를 호출하지 않는다.

### Verification

- 전체 단위 테스트: 173개 중 162개 통과, 환경 전용 11개 skip, 실패 0.
- AI 스캔 객체에 새우 추정 재료를 강제로 넣어도 `canCompareKnownConflicts=false`, `verdict=ask`를 유지하는 회귀 테스트를 추가했다.
- 4개 언어 사전의 키 일치와 보간 변수 테스트를 통과했다.
- TypeScript와 Next.js 프로덕션 빌드는 아래 최종 검증 결과로 갱신한다.

### Trade-offs and Remaining Risks

- 일반 음식 지식으로 “들어갈 가능성이 있는 재료”를 미리 경고하지 않으므로 정보량은 줄지만, 실제 매장 사실처럼 보이는 오판 경로를 제거한다.
- 카카오 장소를 사용자가 확인하는 것만으로는 성분 자료가 생기지 않는다. 해당 장소·메뉴와 공식 브랜드 또는 매장 확인 재료 데이터가 별도로 정확히 연결돼야 한다.
- 실제 사진 OCR 정확도·지연·비용은 실제 사진과 사람 정답 manifest가 없어 아직 측정하지 않았다.
