# 요청 단위 목데이터·실사용 데모 모드

> 2026-08-26 변경: 요청 단위 데모 전환은 고객 메뉴 사진 스캔과 주변 추천에서 모두 제거됐다. 자동 테스트 fixture만 내부에 남기고 고객 스캔은 [Bedrock 실연동 전용 메뉴판 스캔](2026-08-26-bedrock-live-only-menu-scan.md)으로 대체됐다.

## Problem

하나의 모바일 웹에서 발표용 고정 시연과 실제 사진·공공데이터 연동 시연을 빠르게 왕복해야 했다. 기존 전역 환경변수 기반 `demo/hybrid` 동작은 키가 없거나 실호출이 실패할 때 fixture를 사용할 수 있어, 발표자가 현재 보고 있는 결과가 실데이터인지 목데이터인지 오해할 가능성이 있었다.

## Evidence

- 기존 스캔은 `AI_MODE` 전역값으로 Bedrock 또는 데모 메뉴를 선택했고 화면의 `DEMO` 버튼과 일반 셔터가 동일 API를 호출했다.
- 메뉴젠과 C002는 키 미설정 또는 `hybrid` 실패 시 fixture를 반환했다.
- 사용자는 목데이터 시연과 실제사용 시연을 화면에서 분리하고 연결 전환만으로 왕복하기를 요청했다.
- 변경 전 자동 테스트 18개가 통과했다. 변경 후 모드 경계 테스트 3개를 추가해 전체 21개가 통과했다.

## Goal

발표자가 스캔 화면에서 한 번의 선택으로 실행 모드를 바꾸고, 각 요청의 데이터 출처가 명확하며, 실사용 실패가 목데이터 성공처럼 보이지 않게 한다.

## Requirements

- 목데이터 모드는 사진·키·네트워크 없이 전체 사용자 흐름을 완료한다.
- 실사용 모드는 실제 사진과 Bedrock을 사용한다.
- 메뉴젠·C002·WHO/IUIS 분석도 스캔에 사용한 모드를 이어받는다.
- 실사용 모드의 키 누락과 호출 실패는 fixture로 대체하지 않는다.
- 두 모드 모두 스캔 성공 직후 `내 조건` 단계로 이동한다.
- 기존 모드 미지정 서버 호출은 환경변수 기반 동작을 유지한다.

## Alternatives

1. **서버 환경변수만 변경**: 구현은 단순하지만 모드 전환 때마다 컨테이너 재시작이 필요하고 발표 화면에서 현재 모드를 확인하기 어렵다.
2. **실사용 실패 시 자동 fixture 폴백**: 시연 중단은 줄지만 실제 연결 성공처럼 보일 수 있어 검증 가능성이 낮다.
3. **요청 단위 강제 모드**: 화면에서 즉시 전환할 수 있고, 실사용 오류를 명시적으로 보존한다.

## Decision

`POST /api/scan`의 multipart `mode`와 `POST /api/allergens/analyze`의 `dataMode`에 `fixture|live`를 전달하는 요청 단위 강제 모드를 선택했다. `fixture`는 항상 내장 데이터를 사용하고, `live`는 Bedrock과 실데이터 소스만 시도한다. 메뉴 상세는 가장 최근 성공한 스캔의 모드를 유지해 동일한 출처 경계를 사용한다.

## Trade-offs

- 발표 중 서버 재시작 없이 전환할 수 있지만 클라이언트와 API가 모드 값을 함께 관리해야 한다.
- 실사용 실패를 숨기지 않으므로 키나 네트워크가 준비되지 않은 발표에서는 오류가 보인다. 대신 목데이터 결과를 실연동 결과로 오인하지 않는다.
- Ingredient DB와 식약처 19종 taxonomy는 두 모드 모두 로컬 정규화 기준으로 사용한다. `live`는 모든 계산이 원격이라는 뜻이 아니라 외부 데이터 소스를 fixture로 대체하지 않는다는 뜻이다.
- 모드 미지정 내부 호출은 하위 호환을 위해 `ALLERGEN_DATA_MODE`의 `hybrid` 정책을 유지한다.

## User Contribution

사용자가 실제사용 데모와 목데이터 데모를 분리하고, 연결만 전환해 왕복 시연하며, 스캔 후 다음 단계로 이동해야 한다는 시연 요구를 정의했다.

## AI Assistance

AI가 요청 단위 모드 계약, 모바일 전환 UI, Bedrock·메뉴젠·C002·WHO/IUIS 모드 전달, 실패 출처 표시, 회귀 테스트와 문서를 구현했다.

## Implementation

- 모바일 전환과 단계 이동: [../../components/CustomerApp.tsx](../../components/CustomerApp.tsx)
- 스캔 강제 모드: [../../app/api/scan/route.ts](../../app/api/scan/route.ts), [../../lib/scan.ts](../../lib/scan.ts)
- 근거 엔진 모드 전달: [../../lib/allergen-engine.ts](../../lib/allergen-engine.ts)
- 외부 소스 폴백 경계: [../../lib/integrations/rda-menugen.ts](../../lib/integrations/rda-menugen.ts), [../../lib/integrations/mfds-c002.ts](../../lib/integrations/mfds-c002.ts), [../../lib/integrations/who-iuis.ts](../../lib/integrations/who-iuis.ts)
- 경계 회귀 테스트: [../../tests/demo-mode.test.ts](../../tests/demo-mode.test.ts)

## Verification

- TypeScript 검사: Passed (`npm run typecheck`, 2026-08-19)
- 자동 테스트: Passed (21/21, `npm test`, 2026-08-19)
- Next.js 프로덕션 빌드: Passed (`npm run build`, 2026-08-19)
- Docker 이미지 재빌드와 컨테이너 헬스체크: Passed (`aws_project-eatsafe-1`, `healthy`, 2026-08-19)
- 로컬 API 목데이터 스캔: Passed (`fixture/fixture`, 메뉴 6개)
- 로컬 API 실사용 입력 검증: Passed (이미지 없는 요청 HTTP 400)
- fixture 강제 모드가 키 존재 여부와 무관하게 고정 메뉴젠·C002 데이터를 반환: Passed
- live 강제 모드에서 키가 없을 때 빈 결과와 `healthy: false`를 반환하고 fixture를 사용하지 않음: Passed
- WHO/IUIS live 동기화: Passed (`mode: live`, `healthy: true`, 로컬 Docker API)
- 실제 Bedrock·메뉴젠·C002 자격 증명 호출: Not measured (키 또는 자격 증명 미제공)

## Result

스캔 화면에서 `목데이터 데모`와 `실사용 데모`를 즉시 전환하고, 성공 시 동일한 다음 단계로 이동한다. 선택한 모드는 메뉴 상세 근거 분석까지 유지되며 실연동 장애는 화면의 실패 출처와 메시지로 드러난다.

## Remaining Risks

- 실제 Bedrock 모델 접근, 메뉴젠 키, C002 키는 제공 후 별도 실호출 검증이 필요하다.
- WHO/IUIS 공식 사이트 장애 시 live 모드는 내장 상세를 함께 보여주되 `healthy: false`와 동기화 실패를 명시한다.
- 요청 모드는 인증 경계가 아니므로 운영 환경에서 실데이터 접근 권한·요금 제어를 별도로 구현해야 한다.

## Retrospective

데모 안정성과 실연동 신뢰성은 같은 폴백 정책으로 달성하기 어렵다. 모드를 요청 계약으로 분리하니 발표용 안정성은 유지하면서 실사용 검증의 실패 신호도 보존할 수 있었다.
