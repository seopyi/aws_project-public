# Docker 우선 단일 Next.js MVP

> 후속 결정: [다중 출처 알레르겐 증거 엔진](2026-08-19-multi-source-allergen-evidence.md)

## Problem

빈 작업공간에서 7일 제안서의 고객 모바일 웹, 사장님 검증 포털, 3초 폴링, 접근성 음성, AWS 연동 지점을 빠르게 하나의 실행 가능한 데모로 만들어야 했다. AWS 계정이나 모델 접근 권한은 현재 작업환경에서 확인되지 않았다.

## Evidence

- 사용자 제공 제안서는 Next.js 고객 화면, REST API, 3초 폴링, Bedrock, DynamoDB, Polly, S3/CloudFront를 제안했다.
- 작업 시작 시 저장소에 애플리케이션 소스와 Git 메타데이터가 없었다.
- 로컬 환경에서 Node.js 22.15.0과 Docker 29.2.1, Docker Compose 5.0.2를 확인했다.
- AWS 자격 증명과 Bedrock 모델 접근 여부: Unknown.

## Goal

AWS 권한 유무와 무관하게 핵심 검증 루프를 시연하고, 권한이 준비되면 Bedrock·Polly를 환경변수로 켤 수 있는 Docker 실행 단위를 제공한다.

## Requirements

- `verifiedAt`이 없으면 절대 `safe`가 되지 않는다.
- 고객 질문과 사장님 답변이 3초 이내 폴링 주기로 연결된다.
- 모바일 웹과 사장님 포털을 동일 배포 단위로 제공한다.
- 데모 상태는 컨테이너 재시작 뒤에도 유지된다.
- 구체 요구사항은 [../requirements.md](../requirements.md)에 기록했다.

## Alternatives

1. **AWS 서버리스만 구현**: 목표 아키텍처와 가장 가깝지만 계정·IAM·모델 접근 지연이 로컬 데모를 막을 수 있다.
2. **분리된 React SPA + Express API**: 배포 경계는 명확하지만 두 빌드와 CORS, 정적 자산 배포 구성이 늘어난다.
3. **단일 Next.js 앱 + 교체 가능한 AWS 어댑터**: 고객/파트너 화면과 API를 한 이미지로 배포할 수 있고 데모 폴백을 유지할 수 있다.

## Decision

단일 Next.js 16 애플리케이션을 선택했다. App Router API가 고객/파트너 화면과 함께 배포되고, 기본 JSON 파일 저장소는 Docker named volume을 사용한다. 메뉴 분석은 이후 [요청 단위 데모 데이터 모드](2026-08-19-explicit-demo-data-modes.md)로 전환했으며, 음성은 `SPEECH_MODE`로 Polly 어댑터를 선택한다.

## Trade-offs

- 단일 이미지와 동일 출처 API로 데모가 단순해지는 대신 프론트/백엔드가 독립적으로 확장되지 않는다.
- JSON 파일은 Docker 로컬 데모에 적합하지만 다중 인스턴스 동시 쓰기를 보장하지 않는다.
- 3초 폴링은 구현과 관찰이 쉽지만 요청 수가 늘어난다.
- 브라우저 음성 폴백은 계정 없이 동작하지만 음질과 음성 종류가 기기마다 다르다.

## User Contribution

사용자가 서비스 제안서, 5단계 고객 흐름과 파트너 포털이 포함된 시각 참고 이미지, Docker까지 포함한 구현 요청을 제공했다.

## AI Assistance

AI가 요구사항을 구조화하고 Next.js UI/API, 판정 엔진, 파일 저장소, AWS 선택 어댑터, Docker 구성, 테스트와 문서를 작성했다.

## Implementation

- 고객 흐름: [../../components/CustomerApp.tsx](../../components/CustomerApp.tsx)
- 사장님 포털: [../../components/PartnerPortal.tsx](../../components/PartnerPortal.tsx)
- 판정 엔진: [../../lib/judge.ts](../../lib/judge.ts)
- 검증 상태 저장: [../../lib/store.ts](../../lib/store.ts)
- 컨테이너: [../../Dockerfile](../../Dockerfile), [../../compose.yaml](../../compose.yaml)

## Verification

- TypeScript 검사: Passed (`npm run typecheck`, 2026-08-19)
- Next.js 프로덕션 빌드: Passed (`npm run build`, 2026-08-19)
- 판정 엔진 단위 테스트: Passed (5/5, `npm run test`, 2026-08-19)
- Docker 이미지 빌드와 헬스체크: Passed (`docker compose up --build -d`, container healthy, 2026-08-19)
- API 왕복: Passed (된장찌개 `ask` → 사장님 `아니오` → `safe`, QR HTTP 200, 2026-08-19)
- 브라우저 시각/상호작용 QA: Passed at desktop and 390px mobile viewport after one overflow correction (2026-08-19)
- 실제 Bedrock/Polly 호출: Not measured (자격 증명 미제공)

## Result

프로덕션 빌드 가능한 고객/사장님 통합 MVP가 생성됐다. 컨테이너 헬스체크와 고객 질문/사장님 답변/고객 재판정 왕복이 통과했다.

## Failed Attempts and Changes

- 첫 TypeScript 검사에서 Polly의 `Uint8Array<ArrayBufferLike>`가 Fetch `BodyInit`에 맞지 않았다. 응답 직전에 새 `ArrayBuffer`로 복사해 해결했다.
- 390px 브라우저 QA에서 단계 표시의 숨겨진 텍스트 `gap`이 11px 가로 스크롤을 만들었다. 모바일 구간에서 gap을 0으로 바꿨다.

## Remaining Risks

- 실제 알레르기 안전성은 검증된 원재료 데이터와 교차오염 절차 없이는 보장할 수 없다.
- 파일 저장소는 단일 인스턴스 전용이다.
- 실제 스크린리더와 접근성 당사자 테스트는 수행하지 않았다.
- Bedrock 출력 품질과 모델 접근 권한은 검증하지 않았다.

## Retrospective

핵심 차별점은 이미지 인식 자체가 아니라 `미검증 → 질문 → 매장 답변 → 재판정` 상태 전이다. 따라서 데모의 우선순위도 이 왕복과 안전 불변 규칙에 두었다.
