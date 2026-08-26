# 카카오 실연동 전용 주변 추천

> 2026-08-26 변경: 이 기록에서 별도 유지한다고 적은 메뉴 사진 fixture/live 데모도 [Bedrock 실연동 전용 메뉴판 스캔](2026-08-26-bedrock-live-only-menu-scan.md)으로 대체됐다.

## Problem

주변 추천 화면이 목데이터 지도와 실제 카카오 지도를 함께 지원하고 사용자가 모드를 직접 전환했다. 실제 장소·관광·프랜차이즈 연결을 검증하는 단계에서는 이 선택지가 현재 결과의 출처를 혼동시키고, 기본값이 목데이터라 실제 연동 문제를 가릴 수 있었다.

## Evidence

- `NearbyRestaurantExplorer`가 `DemoFocusMap`과 `LiveKakaoMap`을 모드에 따라 전환했다.
- 주변 추천 요청 본문이 `mode: fixture|live`를 받아 클라이언트가 데이터 소스를 결정했다.
- 사용자가 목데이터 지도와 모드 선택을 제거하고 카카오 실연동만 사용하자고 결정했다.
- 변경 후 로컬 화면에서 실제 카카오 지도와 강남역 기준 식당 9개가 표시됐다.

## Goal

주변 추천의 장소 검색과 지도 표시를 항상 실제 카카오 경로로 실행하고, 목데이터를 실제 장소 결과로 오해할 가능성을 없앤다.

## Requirements

- 주변 추천 UI에서 목데이터 지도와 데이터 모드 전환을 제거한다.
- 주변 추천 API는 클라이언트가 `fixture`를 보내도 이를 실행 모드로 채택하지 않는다.
- 카카오 키 또는 호출에 문제가 생기면 목데이터로 대체하지 않고 오류를 노출한다.
- 메뉴 사진 스캔의 별도 fixture/live 데모 기능은 이번 변경 범위에서 유지한다.
- 실제 메뉴·알레르겐 연결 여부를 보여주는 근거 표시는 유지한다.

## Alternatives

1. 목데이터 모드를 숨기기만 하고 API 계약은 유지한다: 화면은 단순해지지만 직접 요청으로 fixture를 다시 사용할 수 있다.
2. 운영 환경변수로만 live를 강제한다: 배포 설정에 따라 동작이 달라지고 코드 계약이 불명확하다.
3. 주변 추천 API에서 live를 고정하고 목지도 구현을 제거한다: UI와 서버 경계가 같은 규칙을 보장한다.

## Decision

세 번째 안을 선택했다. 주변 추천 요청에서는 `mode`를 계약에서 제거하고 서버 라우트가 `searchKakaoPlaces(..., "live")`를 직접 호출한다. 지도 컴포넌트는 `LiveKakaoMap`만 렌더링하며 결과에는 선택 UI 대신 `KAKAO` 출처 배지만 표시한다.

## Trade-offs

- 실제 연동 상태가 분명해지지만 카카오 키·네트워크 장애 시 사용할 오프라인 대체 지도가 없다.
- 사용자가 위치를 공유하지 않으면 실제 카카오 검색을 강남역 기준 좌표로 수행한다. 이 좌표는 목데이터가 아니지만 사용자 현재 위치도 아니다.
- 내부 단위 테스트용 fixture 데이터와 메뉴 스캔 데모는 남아 있으므로 저장소 전체에서 fixture 코드가 사라진 것은 아니다.

## User Contribution

사용자가 실제 장소 연결을 중심으로 제품을 밀고 가려면 목데이터 지도와 모드 선택이 더 이상 필요하지 않다고 판단하고, 주변 추천을 카카오 실연동으로 고정하도록 요구했다.

## AI Assistance

AI가 기존 UI·API 모드 전달 경계를 조사하고 목지도 컴포넌트, 전환 UI, 관련 스타일을 제거했다. 요청 파서와 서버 라우트를 live 전용으로 바꾸고 회귀 테스트, 다국어 기준 위치 문구, 실화면 검증과 이 기록을 작성했다.

## Implementation

- 카카오 전용 지도와 주변 추천 UI: [../../components/NearbyRestaurantExplorer.tsx](../../components/NearbyRestaurantExplorer.tsx)
- 부모 화면의 모드 결합 제거: [../../components/CustomerApp.tsx](../../components/CustomerApp.tsx)
- live 전용 서버 호출: [../../app/api/restaurants/recommend/route.ts](../../app/api/restaurants/recommend/route.ts)
- 클라이언트 모드 제거 요청 계약: [../../lib/restaurant-recommendation-request.ts](../../lib/restaurant-recommendation-request.ts)
- 회귀 테스트: [../../tests/restaurant-recommendation-request.test.ts](../../tests/restaurant-recommendation-request.test.ts)

## Verification

- TypeScript 검사: Passed.
- 전체 자동 검사: Passed (`npm run check`, 167개 중 156개 통과, 11개 환경 의존 테스트 건너뜀, 실패 0개).
- Next.js 프로덕션 빌드: Passed (`npm run build`).
- 로컬 실화면: 목지도 없음, 모드 전환 없음, 실제 카카오 지도 있음, `KAKAO` 출처 배지 표시, 식당 9개 반환.
- 클라이언트가 `mode: fixture`를 보내도 요청 파서 결과에 모드가 포함되지 않음: Passed.

## Result

주변 추천은 화면과 서버 모두 카카오 실연동 한 경로만 사용한다. 목데이터 지도와 전환 UI는 제거됐고, 실제 카카오 호출이 실패하면 fixture 성공처럼 보이지 않는다.

## Failed Attempts and Changes

구현 중 실패한 접근은 없었다. 다만 UI만 숨기면 서버의 fixture 우회가 남는 문제를 피하기 위해 요청 계약과 서버 호출까지 함께 변경했다.

## Remaining Risks

- `KAKAO_REST_API_KEY`, 카카오 JavaScript 키와 등록 도메인이 유효해야 한다.
- 카카오 장애 시 주변 추천 전체가 실패하므로 오류 안내와 운영 모니터링이 중요하다.
- 강남역 기준 위치와 사용자의 실제 위치를 혼동하지 않는지 사용자 이해도는 아직 측정하지 않았다.

## Retrospective

발표 안정성을 위한 fixture와 실제 장소 신뢰성을 확인하는 주변 검색은 목표가 달랐다. 주변 추천에서 모드 선택을 제거하고 실패를 그대로 노출하니, 현재 화면이 실제 카카오 결과인지 판단하는 경계가 단순해졌다.
