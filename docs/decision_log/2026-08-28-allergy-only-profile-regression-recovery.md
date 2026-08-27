# 알레르기 전용 프로필 계약 복구

## Problem

고객 프로필에서 제거했던 식이 조건 선택기가 핵심 모듈 분리 뒤 다시 나타났다. 같은 시점에 로컬 메뉴 분석도 실패해 하나의 화면 회귀처럼 보였지만, 실제로는 식이 조건 코드 회귀와 만료된 Bedrock 인증값이라는 별도 원인이 겹쳐 있었다.

## Evidence

- 기준 커밋 `9127979`의 `CustomerApp`은 저장된 `profile.diets`를 빈 배열로 정리했고 고객 화면과 빠른 편집기에 식이 조건 선택기를 렌더링하지 않았다.
- 리팩터링 커밋 `b49163d`는 해당 정리 효과를 삭제하고 `DietaryNeedsPicker`를 새로 추가했으며, 디자인 계약 테스트도 식이 조건이 보여야 한다고 반대로 바꿨다.
- 리팩터링 기록에는 `식단 조건 유지`가 요구사항으로 추가돼 앞선 사용자 결정을 덮어썼다.
- 로컬 개발 로그의 실제 `/api/scan` 실패는 Bedrock HTTP 403과 `Bearer Token has expired`였다. `.env`에는 `ABSK` 형식의 Bedrock 단기 API 키만 있고 AWS CLI에 갱신 가능한 프로필이나 자격 증명은 없다.

## Goal

고객이 알레르기 식품만 선택하도록 제품 범위를 복구하고, 기존 저장값이나 직접 판정 요청에 남은 식이 조건이 결과에 다시 적용되지 않게 한다. 메뉴 분석 실패는 코드 회귀와 분리해 실제 인증 원인을 남긴다.

## Requirements

- 내 정보와 주변 조건 빠른 편집기에서 식이 조건 선택기를 제거한다.
- 결과의 적용 조건 요약과 첫 방문 고지에서 식이 조건 문구를 제거한다.
- 이전 버전이 저장한 식이 조건을 복원하거나 판정 API에 전달하지 않는다.
- 내부 메뉴·재료 타입을 한 번에 제거해 무관한 판정·주변 추천 코드를 깨뜨리지 않는다.
- 메뉴 스캔 파이프라인의 구조 회귀와 외부 인증 만료를 구분해 검증한다.

## Alternatives

1. 선택기만 숨기기: 화면은 복구되지만 기존 저장값이 판정에 계속 들어갈 수 있다.
2. `Diet` 타입과 모든 관련 엔진 코드를 즉시 삭제하기: 제품 범위는 명확하지만 주변 추천과 메뉴 근거 로직까지 큰 변경이 된다.
3. 고객 UI와 프로필 저장·판정 입력 경계에서 식이 조건을 빈 값으로 정규화하고 내부 타입은 유지하기: 사용자 계약을 복구하면서 회귀 범위를 제한한다.

## Decision

세 번째 안을 선택했다. `DietaryNeedsPicker`를 삭제하고 두 편집 화면과 결과 요약에서 사용을 제거한다. `sanitizeProfile`은 이전 저장값이나 판정 요청에 식이 조건이 있어도 항상 빈 배열로 정규화한다. 고객에게 보이는 네 언어 동의·홈 문구도 알레르기 식품 기준으로 맞춘다.

로컬 메뉴 분석 인증은 코드로 우회하지 않는다. 운영 EC2는 인스턴스 역할을 사용하지만 로컬은 만료된 단기 Bedrock API 키만 있어, 새 키 발급 또는 갱신 가능한 AWS 자격 증명 설정 전까지 실제 외부 호출 검증은 별도 진행한다.

## Trade-offs

- `Profile.diets`와 메뉴 재료의 `violates` 타입은 남아 있어 내부 모델만 보면 식이 조건을 지원하는 것처럼 보일 수 있다. 고객 입력 경계의 빈 배열 계약을 테스트로 고정한다.
- 저장 프로필 버전을 올리지 않아 기존 기록 자체는 유효하지만 식이 조건 값만 버린다.
- 단기 Bedrock 키는 간편하지만 세션보다 오래 실행하는 로컬 개발 서버에서는 다시 만료될 수 있다. 장기 키는 관리가 쉽지만 AWS가 탐색 용도로만 권장하므로 자동 생성하지 않았다.

## User Contribution

사용자가 식이 조건을 이미 제거했고 메뉴 분석도 정상 동작했는데 두 문제가 다시 생겼다고 제보해, 최근 리팩터링 전후 계약을 직접 비교할 수 있게 했다.

## AI Assistance

Codex가 Git 이력과 결정 기록을 비교해 식이 조건 회귀 커밋을 특정하고, 서버 로그와 값 노출 없는 환경 점검으로 메뉴 분석의 만료 인증 원인을 분리했다. 고객 UI·저장 경계·테스트·다국어 문구를 수정하고 검증했다.

## Implementation

- 고객 화면과 저장값 정리: [../../components/CustomerApp.tsx](../../components/CustomerApp.tsx), [../../components/ProfileQuickEditor.tsx](../../components/ProfileQuickEditor.tsx), [../../lib/profile-storage.ts](../../lib/profile-storage.ts)
- 계약 테스트: [../../tests/customer-design-contract.test.ts](../../tests/customer-design-contract.test.ts), [../../tests/profile-storage.test.ts](../../tests/profile-storage.test.ts), [../../tests/judge-request.test.ts](../../tests/judge-request.test.ts)
- 고객 문구: [../../locales/ko.json](../../locales/ko.json), [../../locales/en.json](../../locales/en.json), [../../locales/ja.json](../../locales/ja.json), [../../locales/zh.json](../../locales/zh.json)
- 대체되는 리팩터링 요구사항: [2026-08-27-core-module-boundaries.md](2026-08-27-core-module-boundaries.md)

## Verification

- 네 언어 JSON 파싱: Passed.
- TypeScript 검사: Passed.
- 식이 조건 저장값 제거, 고객 화면 미노출, 판정 입력 제거 계약 테스트: Passed.
- 전체 단위 테스트: 221개 중 210 Passed, 선택적 PostgreSQL 통합 11개 Skipped, 0 Failed.
- Next.js 16.3.1 프로덕션 빌드와 TypeScript 검사: Passed.
- 로컬 브라우저의 `내 정보`: 알레르기 식품 선택만 표시되고 식이 조건 문구·선택기는 없음. 브라우저 오류 로그 0건.
- 실제 로컬 Bedrock 스캔: Blocked by expired local API key; code-independent scan pipeline test remains available.

## Result

고객 프로필은 다시 알레르기 식품 전용으로 정규화된다. 식이 조건 선택기와 결과 요약, 첫 방문 고지의 식이 조건 표현을 제거했으며 이전 저장값도 판정에 사용하지 않는다. 실제 로컬 메뉴 분석 복구 완료 여부는 Bedrock 인증 갱신 뒤 확인한다.

## Failed Attempts and Changes

- 핵심 모듈 분리에서 현재 타입과 테스트를 일관되게 유지하려다, 사용자가 이미 제거한 기능을 정상 계약으로 잘못 해석했다. 구조 일관성보다 최신 사용자 결정과 기준 커밋 동작을 먼저 확인하도록 순서를 바꿨다.
- 처음에는 식이 조건 선택기만 제거하는 이전 방식으로 복구하려 했지만, 저장값과 직접 판정 요청에도 값이 남을 수 있어 프로필 정규화 경계까지 빈 배열로 고정했다.
- 메뉴 분석 실패를 새 훅의 동작 차이로 의심했으나 전후 코드를 비교한 뒤 실제 서버 로그에서 만료된 Bearer Token을 확인했다.

## Remaining Risks

- AWS 콘솔 로그인과 새 로컬 Bedrock 키 발급이 필요하다. 실제 사진 스캔은 그 뒤 재검증해야 한다.
- 내부 `Diet` 타입과 주변 추천용 식이 충돌 로직의 장기 제거 여부는 별도 범위다.
- 고객 네 언어 전체 흐름의 브라우저 회귀 자동화는 아직 없다.

## Retrospective

리팩터링에서 현재 코드와 테스트를 맞추는 것만으로는 제품 요구사항을 보존할 수 없다. 삭제된 기능은 부재 자체가 계약이므로, 최신 사용자 결정과 삭제를 고정한 테스트를 함께 유지해야 한다. 동시에 한 화면에서 관찰된 두 실패도 로그 근거가 다르면 별도 원인으로 다뤄야 한다.
