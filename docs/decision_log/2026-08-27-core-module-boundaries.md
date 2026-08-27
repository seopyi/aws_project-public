# 핵심 모듈 공개 계약을 유지한 책임 분리

> 2026-08-28 후속 변경: 이 기록의 `식단 조건 유지` 요구사항과 관련 구현은 사용자가 앞서 확정한 알레르기 전용 프로필 범위를 잘못 덮어쓴 회귀였다. [알레르기 전용 프로필 계약 복구](2026-08-28-allergy-only-profile-regression-recovery.md)가 해당 결정을 대체한다. 모듈 분리 결정과 나머지 검증 결과는 유지한다.

## Problem

알레르기 판정 정책, 사용자 식단, 다국어 메뉴 설명, 메뉴 스캔, 주변 식당 UI가 서로 다른 시기에 확장되면서 실제 계약과 결정 기록이 어긋났다. 동시에 고객 화면과 서버 저장소의 조율 책임이 네 개 큰 파일에 집중돼 작은 변경도 지도 수명주기, Bedrock 요청, PostgreSQL 트랜잭션 같은 무관한 영역을 함께 건드릴 위험이 있었다.

## Evidence

- 기준 데이터 우선 결정은 AI 단독 추정을 `ask`로 제한했지만 변경 전 판정 경로와 테스트 일부는 `avoid`를 허용했다.
- 낮은 신뢰도의 C002 가공제품 사례가 권위 자료와 함께 있을 때 검증 알레르겐으로 승격될 수 있었다.
- 고객 화면은 저장된 식단 조건을 자동 삭제했고, `MenuItem.localizedDescriptions`는 스캔 응답에는 있어도 `menus` 테이블 왕복에서 소실될 수 있었다.
- 기준 커밋 `9127979` 대비 공개 조율 파일의 줄 수는 `CustomerApp.tsx` 475줄, `NearbyRestaurantExplorer.tsx` 619줄, `lib/scan.ts` 438줄, `runtime-repository.ts` 676줄이었다.

## Goal

판정·저장·화면 계약을 같은 정책으로 맞추고, 기존 라우트와 호출자가 사용하는 공개 함수·컴포넌트 계약을 깨지 않으면서 변경 책임을 도메인별 모듈로 분리한다.

## Requirements

- 검증된 알레르기 충돌만 `avoid`, AI 단독 추정은 `ask`로 처리한다.
- C002는 보조 경고로 유지하고 검증 알레르겐으로 승격하지 않는다.
- 식단 조건과 네 언어 메뉴 설명이 화면·저장·재조회에서 유지된다.
- `/api/judge`는 중첩 메뉴·프로필 입력을 런타임에서 검증한다.
- `CustomerApp`, `NearbyRestaurantExplorer`, `analyzeMenu`, 런타임 저장소의 외부 계약은 유지한다.
- 스캔 전체 흐름은 외부 OCR·Bedrock·DB 호출 없이 테스트할 수 있어야 한다.
- PostgreSQL 트랜잭션과 advisory lock 경계는 도메인 작업 단위 그대로 유지한다.

## Alternatives

1. 큰 파일을 유지하고 함수만 정렬: 변경량은 작지만 책임 결합과 외부 의존성 테스트 문제를 해결하지 못한다.
2. 공개 API와 상태 관리를 한 번에 교체: 구조는 자유롭지만 현재 라우트·화면·테스트의 회귀 범위가 커진다.
3. 기존 공개 파일을 파사드로 남기고 내부를 훅·어댑터·도메인 저장소로 분리: 호출자 변경을 최소화하면서 책임 경계를 검증할 수 있다.

## Decision

세 번째 안을 선택했다. 고객 화면은 새 전역 상태 라이브러리 없이 React 훅과 하위 컴포넌트로 분리했다. 주변 식당 화면에서 검색 상태, Kakao 지도 SDK 수명주기, 근거 계산, 상세 서랍을 각각 독립 모듈로 이동했다.

`lib/scan.ts`는 `analyzeMenu` 파사드와 전체 순서만 유지한다. Bedrock 요청·Guardrail, OCR JSON 파싱, 음식 지식 조립을 `lib/scan/*`로 옮겼다. `ScanDependencies`와 `analyzeMenuWithDependencies`를 추가해 테스트가 CLOVA·Bedrock·DB 어댑터를 대체할 수 있게 했다.

`lib/db/runtime-repository.ts`는 기존 이름을 재내보내는 파사드로 유지하고 메뉴·지식, 스캔, 질문, 현장 제보, 데모 상태 저장소를 분리했다. 공통 행 매핑과 upsert만 `runtime/shared.ts`에서 공유하고 각 트랜잭션 본문은 도메인 저장소에 남겼다.

## Trade-offs

- 파일과 import 수는 늘었지만 변경 책임과 테스트 경계가 명시적으로 드러난다.
- `runtime/shared.ts`에는 행 타입·매핑·upsert가 함께 있어 추가 스키마가 늘면 다시 분리할 수 있다.
- 스캔 의존성 인터페이스가 내부 SDK 타입을 일부 노출하지만 기존 `analyzeMenu` 호출자는 영향을 받지 않는다.
- 줄 수 감소는 구조 변화의 확인값일 뿐 유지보수성·성능 개선을 직접 측정한 지표는 아니다. 런타임 성능 변화는 Not measured.

## User Contribution

사용자는 중단돼 있던 리팩터링, 판정·DB·UI 계약 정리, 검증, 원격 푸시까지 한 번에 마무리하라고 범위를 확정했다. 로컬 메뉴 분석이 배포와 다르게 실패하는 현상도 직접 제보해 Guardrail 런타임 설정 차이를 함께 바로잡았다.

## AI Assistance

Codex가 기존 staged/unstaged 변경과 결정 기록을 조사하고, Next.js 16의 Client Component 경계를 확인했다. 판정 정책·요청 검증·DB 마이그레이션을 검증하고 UI, 스캔, PostgreSQL 저장소를 파사드 뒤 모듈로 분리했다. 단위·통합·빌드·인프라·Docker·브라우저·실제 스캔 검증과 기록 작성을 수행했다.

## Implementation

- 고객 분석 상태: [../../components/hooks/useCustomerMenuAnalysis.ts](../../components/hooks/useCustomerMenuAnalysis.ts)
- 주변 식당 파사드와 하위 모듈: [../../components/NearbyRestaurantExplorer.tsx](../../components/NearbyRestaurantExplorer.tsx), [../../components/nearby](../../components/nearby)
- 스캔 파사드와 어댑터: [../../lib/scan.ts](../../lib/scan.ts), [../../lib/scan](../../lib/scan)
- PostgreSQL 저장소 파사드와 도메인 저장소: [../../lib/db/runtime-repository.ts](../../lib/db/runtime-repository.ts), [../../lib/db/runtime](../../lib/db/runtime)
- 저장소 소스와 루트 실행 산출물의 ignore 경계: [../../.gitignore](../../.gitignore)
- 판정 입력 계약: [../../lib/judge-request.ts](../../lib/judge-request.ts)
- 다국어 메뉴 저장: [../../db/migrations/012_menu_localized_descriptions.sql](../../db/migrations/012_menu_localized_descriptions.sql)
- 외부 호출 없는 스캔 테스트: [../../tests/scan-pipeline-dependencies.test.ts](../../tests/scan-pipeline-dependencies.test.ts)

## Verification

- `npm run check`: 221개 중 210 Passed, 선택적 PostgreSQL 테스트 11개 Skipped, 0 Failed.
- `npm run db:test`: 실제 로컬 PostgreSQL 통합 테스트 16/16 Passed. 012 마이그레이션 적용과 다국어 메뉴 왕복, 질문 트랜잭션, 촬영 장소 연결을 포함한다.
- `npm run build`: Next.js 16.3.1 프로덕션 빌드 Passed.
- `npm run infra:check`: CDK 타입 검사와 인프라 테스트 6/6 Passed.
- Docker 이미지 재빌드·컨테이너 교체 후 `/api/health`: 앱과 PostgreSQL 모두 정상.
- 로컬 브라우저: 홈, Kakao 주변 검색 9개, 지도 핀, 식당 상세 서랍 렌더링 확인. 브라우저 오류 로그 0건.
- 리팩터링 후 실제 합성 메뉴판: HTTP 200, `clova-bedrock`, 메뉴 3개, 관찰 기록 저장. 기존 지식 3개를 재사용했다.
- 기준 커밋 대비 공개 조율 파일은 `CustomerApp.tsx` 383줄, `NearbyRestaurantExplorer.tsx` 250줄, `lib/scan.ts` 171줄, `runtime-repository.ts` 35줄이 됐다.

## Result

판정 정책과 사용자 화면·DB 계약이 같은 기준으로 동작하고, 네 개 공개 진입점은 기존 호출 계약을 유지하면서 도메인별 내부 모듈을 조율한다. 실제 앱·DB·Kakao 화면·CLOVA/Bedrock 스캔 경로까지 기능 검증을 마쳤다. 성능·장기 유지보수 비용 개선은 측정하지 않았다.

## Failed Attempts and Changes

- UI와 스캔 코드를 옮긴 직후 일부 디자인 계약 테스트가 구현 문자열이 한 파일에 있다고 가정해 실패했다. 검증하려는 사용자 계약은 유지하고, 테스트가 새 지도·검색·Bedrock 모듈을 함께 읽도록 변경했다.
- 주변 식당 상세를 처음 클릭할 때 접힌 결과 패널 때문에 자동화 클릭이 시간 초과됐다. 패널 상태를 확인하고 펼친 뒤 상세 서랍과 오류 로그를 검증했다.
- 배포 이미지와 같던 로컬 메뉴 분석은 Guardrail 환경 변수가 Compose에 전달되지 않아 실패했다. 설정 전달과 설정 누락 시 유효한 일반 text 폴백을 추가한 뒤 실제 스캔으로 재검증했다.
- 기존 `.gitignore`의 `runtime/` 패턴이 새 `lib/db/runtime/` 소스까지 제외하는 것을 커밋 전 점검에서 발견했다. 루트 실행 산출물만 가리키는 `/runtime/`으로 범위를 좁혀 원격 소스 누락을 막았다.

## Remaining Risks

- `eatsok/seopyi` 원격 브랜치 푸시는 완료했지만 프로덕션 배포는 이번 리팩터링 범위에서 실행하지 않았다. 배포 파이프라인 결과는 별도 확인 대상이다.
- `runtime/shared.ts`가 더 커지면 읽기/쓰기 매퍼와 seed/upsert 책임을 추가 분리할 필요가 있다.
- 브라우저 스모크는 한국어 기본 프로필 한 가지이며 네 언어와 모바일 뷰포트 전체 회귀는 자동 E2E로 고정되지 않았다.
- 전체 성공률, p50·p95 지연, Bedrock 호출 비용, 번들 크기 변화는 Not measured.

## Retrospective

큰 파일을 나누는 것보다 먼저 판정·저장·표현 계약을 일치시킨 것이 중요했다. 공개 파사드를 유지한 상태에서 내부 의존성을 어댑터로 만들고 트랜잭션을 도메인별로 옮기면, 구조 변경 자체를 기능 회귀와 분리해 검증할 수 있었다.
