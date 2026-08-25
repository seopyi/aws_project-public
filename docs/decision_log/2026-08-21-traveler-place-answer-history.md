# 여행자 현장 답변 이력과 비검증 경계

> 파일 저장 구현은 이후 [표준 PostgreSQL 공통 데이터 계층](2026-08-21-standard-postgresql-supabase-rds.md)의 unique upsert와 만료 인덱스로 대체됐다. 비검증·상충 표시·30일 집계 경계는 유지한다.

## Problem

입장 전 질문 카드는 직원에게 무엇을 물어볼지는 알려주지만, 이전 여행자가 같은 식당에서 이미 들은 답변을 다음 여행자가 활용하지 못했다. 반대로 여행자 답변을 메뉴 검증이나 안전 점수로 취급하면 실제 레시피 변경·교차오염·오입력 때문에 알레르기 사용자에게 잘못된 확신을 줄 수 있다.

## Evidence

- 기존 질문 카드는 식당을 닫는 순간 답변이 사라졌고 `RuntimeState`에는 매장 운영자 질문만 있었다.
- 기존 결정 기록은 실제 카카오 장소 대부분이 우리 메뉴 DB와 연결되지 않아 카테고리 질문 카드가 주 사용 흐름임을 확인했다.
- 정확하지 않은 여행자 기록을 안전 확률로 바꿀 근거는 없다. 이번 작업에서도 사용자 효용이나 사고 감소율은 측정하지 않았으므로 개선 수치로 주장하지 않는다.

## Goal

직원에게 직접 들은 최근 답변을 다음 여행자가 참고할 수 있게 하되, 업주 인증·안전 판정·먹어도 될 확률로 오독되지 않게 한다.

## Requirements

- 카카오 장소 ID와 안정적인 질문 ID로 기록을 묶는다.
- 질문은 예/아니오형과 서술형을 데이터에서 명시적으로 구분한다.
- 직접 물어봤다는 확인 없이는 저장하지 않는다.
- 예·아니오형 질문은 직원이 질문 카드에서 `O 예 / X 아니요 / ? 모름`을 한 번 눌러 답하게 하고, O/X를 안전 판정으로 해석하지 않는다.
- 식당이 연결되지 않은 촬영 결과의 응답은 화면에만 표시하고 식당 이력으로 저장하지 않는다.
- 같은 브라우저의 동일 식당·질문 기록은 중복 추가하지 않고 갱신한다.
- 최근 30일만 집계하고, 답변이 엇갈리면 그대로 표시한다.
- 여행자 기록은 `verifiedAt`, 메뉴 판정, 업주 확인 상태를 바꾸지 않는다.

## Alternatives

1. 다수결로 안전 확률을 계산한다: 레시피 시점·질문의 표현·직원의 확인 수준이 달라 통계적 확률로 볼 수 없으며, 100%가 아닌 값을 안전 근거로 오독하게 한다.
2. 답변을 받는 즉시 메뉴를 검증 상태로 올린다: 응답자가 업주인지 확인할 수 없고 교차오염도 보장하지 못하므로 기존 안전 불변 규칙을 깨뜨린다.
3. 최근 답변 원문·개수·엇갈림만 보여준다: 사용자가 매장에 가기 전 불확실성을 줄이면서도 최종 확인 책임을 현장에 남길 수 있다.

## Decision

세 번째 안을 선택했다. 답변은 `placeId + questionId`로 조회하고, 브라우저 토큰의 SHA-256 해시를 포함해 같은 기기의 중복을 갱신한다. 30일 TTL을 적용하며 예/아니오가 섞이면 `mixed`, 충분한 응답이 75% 이상 같은 방향이면 `consistent`, 서술형은 `descriptive`로만 표시한다. 이 상태들은 경험의 모양이지 안전 등급이 아니다.

2026-08-25에는 직원 현장 입력을 `답변 기록 → 직접 질문 확인 → 저장`의 다단계 폼에서 질문별 `O 예 / X 아니요 / ? 모름` 직접 선택으로 줄였다. O/X는 “먹어도 됨/안 됨”이 아니라 표시된 질문에 대한 예/아니오이며, 세 버튼은 안전 색상 대신 동일한 중립 계열을 사용한다. 식당 문맥이 있으면 선택 자체를 직원의 직접 응답으로 기록하고, 문맥이 없으면 로컬 화면 상태만 바꾼다. 서술형 질문은 기존 메모와 직접 질문 확인 절차를 유지한다.

MVP 저장소는 기존 `runtime/state.json` 어댑터에 추가했다. 쓰기 큐 안에서 읽기·수정·쓰기를 한 번에 수행해 단일 프로세스의 동시 저장 유실을 막았다. ECS 다중 태스크 운영 전에는 같은 키 구조와 TTL을 DynamoDB로 옮겨야 한다.

## Trade-offs

- 로그인 없이 기기 토큰만 쓰므로 브라우저 데이터를 지우거나 다른 브라우저를 쓰면 새 응답자로 집계된다.
- 직원 신원과 실제 대화 여부를 기술적으로 확인하지 못한다. 직접 질문 확인 체크박스는 고의적 허위 입력을 막지 못한다.
- 예·아니오 버튼을 누르는 행위가 직원의 직접 응답이라는 UI 계약이므로 여행자가 대신 누르는 것을 기술적으로 막지는 못한다.
- 30일은 오래된 정보 노출을 줄이지만, 하루 안에 바뀐 레시피까지 탐지하지 못한다.
- JSON 저장은 발표용 단일 인스턴스에는 단순하지만 ECS 다중 태스크에는 적합하지 않다.

## User Contribution

사용자가 “사용자가 직접 가서 질문 카드로 물어본 답변을 DB에 저장해, 다음 사람이 못 먹고 돌아올 가능성을 낮추자”는 핵심 흐름을 제안했다. 동시에 알레르기 정확도는 100%가 아니면 안전 근거가 될 수 없다는 문제를 반복해서 지적해, 답변 이력을 검증과 분리하는 기준이 됐다.

## AI Assistance

AI가 질문 ID·응답 형식·30일 TTL·기기별 갱신 규칙을 설계하고, 저장 로직·API·질문 카드 입력 UI·식당 상세 이력 UI·테스트를 구현했다. 다수결을 안전 확률로 쓰지 않고 상충 상태를 노출하도록 경계를 코드와 문구에 반영했다.

## Implementation

- 데이터 모델·집계: [../../lib/place-reports.ts](../../lib/place-reports.ts), [../../lib/types.ts](../../lib/types.ts)
- 저장소: [../../lib/store.ts](../../lib/store.ts)
- API: [../../app/api/places/[placeId]/reports/route.ts](../../app/api/places/[placeId]/reports/route.ts)
- 질문 ID·응답 형식: [../../lib/menu-experience.ts](../../lib/menu-experience.ts), [../../data/cuisine-risk.ts](../../data/cuisine-risk.ts)
- 입력·조회 UI: [../../components/StaffCommunicationCard.tsx](../../components/StaffCommunicationCard.tsx), [../../components/PlaceAnswerHistory.tsx](../../components/PlaceAnswerHistory.tsx), [../../components/NearbyRestaurantExplorer.tsx](../../components/NearbyRestaurantExplorer.tsx)
- 질문별 O/X/? 레이아웃과 선택 상태: [../../app/globals.css](../../app/globals.css), [../../app/customer-theme.css](../../app/customer-theme.css)
- 회귀 테스트: [../../tests/place-reports.test.ts](../../tests/place-reports.test.ts), [../../tests/place-report-api.test.ts](../../tests/place-report-api.test.ts), [../../tests/cuisine-risk.test.ts](../../tests/cuisine-risk.test.ts)

## Verification

- 직접 질문 확인, 서술형 답변 필수값, 30일 만료, 혼합·일치 집계: Passed by unit test.
- 동일 브라우저·식당·질문 POST 갱신과 GET 집계: Passed by isolated API test.
- 전체 단위 테스트: Passed, 150개 중 140 passed, 10 skipped, 0 failed.
- Next.js production build와 동적 API route 생성: Passed.
- AWS CDK 인프라 타입 검사와 스택 테스트: Passed, 2/2.
- 로컬 브라우저에서 질문 카드의 O/X/? 9개 버튼, 질문별 96×52px 터치 영역, 가로 넘침 없음 확인: Passed.
- 로컬 브라우저에서 `O 예` 신규 저장 후 같은 브라우저의 `X 아니요` 선택이 이력 1건을 유지한 채 최신 답변으로 갱신되는 흐름: Passed.
- TypeScript 검사와 production build: Pending. 이번 기능 검사 직후, 병행 작업에서 `DishKnowledgeRecord.normalizedAliases`가 필수화됐으나 `lib/db/runtime-repository.ts`, `lib/scan.ts` 생성부가 갱신되지 않은 별도 오류가 발견됐다.
- Docker image build: Not run; 로컬 Docker Desktop daemon이 실행 중이 아니어서 API 연결 단계에서 중단됐다.
- 실제 카카오 식당에서 실제 직원 답변 저장: Not performed; 허위 현장 경험을 만들지 않기 위해 검증하지 않았다.

## Result

식당 상세에서 최근 30일 여행자 답변 이력을 볼 수 있고 직원은 개인 알레르기 카드의 예·아니오형 질문에 O/X/?로 즉시 답할 수 있다. 이력은 메뉴의 검증 상태나 판정을 바꾸지 않으며, 실제 이용자가 못 먹고 돌아오는 비율이 줄었는지는 아직 측정하지 않았다.

## Failed Attempts and Changes

- 처음에는 카테고리 대표 질문을 모두 서술형으로 취급해 “소스에 우유가 들어가나요?”에도 자유 입력만 노출됐다. 질문 문장을 추측하는 로직 대신 카테고리 데이터에 응답 형식을 명시해 예/아니오 버튼을 제공했다.
- 자연어 검색에서 감지한 알레르기는 추천 개수에는 반영됐지만 상세 등급과 질문 카드에는 저장 프로필만 쓰고 있었다. 검색 응답의 활성 조건으로 두 계산을 통일했다.

## Remaining Risks

- 허위·장난·복사 입력을 신고하거나 관리자가 숨기는 기능이 없다.
- 식당 이전·상호 변경 시 같은 카카오 장소 ID의 의미가 유지되는지 운영 점검이 필요하다.
- 다중 인스턴스 배포 전 DynamoDB 조건부 쓰기·TTL·페이지네이션 구현이 필요하다.
- 실제 외국인 여행자의 이해도, 질문 수행률, 재방문 효용은 사용자 테스트가 필요하다.

## Retrospective

불완전한 답변의 가치는 “안전 확률”이 아니라 “현장에서 무엇을 다시 확인해야 하는지 미리 보여주는 것”에 있다. 데이터가 쌓일수록 확신을 키우는 대신, 최신성·개수·상충을 더 분명하게 보여주는 편이 이 서비스의 책임 경계에 맞다.
