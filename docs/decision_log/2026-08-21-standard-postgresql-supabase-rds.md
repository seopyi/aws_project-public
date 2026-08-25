# 표준 PostgreSQL을 로컬·Supabase·AWS RDS 공통 데이터 계층으로 사용

## Problem

공식 한식 카탈로그는 애플리케이션 번들 JSON에서 조회하고, 메뉴·질문·여행자 현장 답변·음식 지식·촬영 관찰은 단일 `runtime/state.json`에 저장했다. 이 구조는 팀원이 같은 데이터를 보거나 여러 서버 인스턴스가 동시에 쓰기 어렵고, 발표에서 실제 DBMS·관계·제약·트랜잭션을 증명할 수 없었다.

## Constraints

- 일주일 프로젝트이므로 기존 API 함수 계약과 화면 동작을 최대한 유지해야 한다.
- Supabase에 종속되면 AWS RDS 이전 시 다시 구현해야 하므로 표준 PostgreSQL을 벗어나지 않아야 한다.
- 공공 레시피는 특정 식당의 실제 레시피나 알레르기 안전 근거로 승격하면 안 된다.
- AWS 계정 자격 증명과 Supabase 원격 연결 문자열은 현재 제공되지 않았으므로 외부 배포 성공을 주장할 수 없다.

## Options Considered

1. JSON + EFS 유지: 변경은 적지만 다중 태스크 쓰기, SQL 조회, 팀 공유 문제를 해결하지 못한다.
2. Supabase SDK·Data API 직접 사용: 빠르게 화면에서 볼 수 있지만 공급자 API에 결합된다.
3. DynamoDB 단일 테이블: AWS 확장에는 맞지만 5개 언어 번역·레시피·재료 관계 조회와 Supabase 테스트 환경을 별도로 구현해야 한다.
4. 표준 PostgreSQL SQL + `pg`: 로컬 Docker, Supabase PostgreSQL, AWS RDS에서 같은 migration과 repository를 재사용할 수 있다.

## Decision

네 번째 안을 선택했다. `DATABASE_URL`을 우선 사용하고 AWS RDS에서는 표준 `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`를 Secrets Manager와 ECS 환경변수로 주입한다. Supabase Auth·Realtime·Data API·전용 SDK는 사용하지 않는다.

공식 메뉴·번역·레시피·재료는 관계형 테이블로 정규화한다. 메뉴의 문화 가이드·출처·검증 질문처럼 형태가 복잡한 값은 JSONB로 보존하되, 질문 상태·현장 답변 만료·로케일·관계는 FK, CHECK, UNIQUE, partial unique index로 제한한다. DB가 없을 때 JSON으로 조용히 폴백하지 않고 health와 카탈로그 API가 503을 반환한다.

Docker Compose는 PostgreSQL health 이후 migration과 실제 데이터 seed를 완료해야 앱을 시작한다. AWS CDK는 private isolated subnet에 단일 RDS PostgreSQL을 정의하고 ECS 보안 그룹만 5432 접근을 허용한다. 실제 운영 전에는 Multi-AZ, 알람, 복구 훈련, 비용 측정이 필요하다.

## Consequences

- 팀 공유는 Supabase connection string 하나로 가능하고, AWS 이전 시 데이터 계층을 다시 쓰지 않는다.
- 질문 생성 중복 방지, 답변과 메뉴 갱신, 촬영 지식 upsert가 DB 트랜잭션과 제약으로 보호된다.
- 생성 JSON은 삭제하지 않고 재현 가능한 seed 입력·출처 해시 감사 자료로만 남는다.
- 애플리케이션 시작은 DB 가용성과 migration 성공에 의존한다. 이는 오류를 숨기지 않는 의도적인 선택이다.
- RDS, ALB, Fargate, WAF는 유휴 상태에서도 비용이 발생한다. CDK 코드는 구현했지만 실제 배포는 비용이 생기므로 자동 실행하지 않았다.

## Evidence

- PostgreSQL 16.15 로컬 컨테이너 migration 2개 적용 및 재실행 성공.
- 실제 적재 행 수: 공식 메뉴 800, 번역 4,000, 레시피 537, 재료 5,933.
- DB 통합 테스트 5/5 Passed: 스키마 제약, 공식/폴백 번역, 질문→답변→메뉴 갱신, 동일 여행자 현장 답변 upsert.
- PostgreSQL을 연결한 전체 애플리케이션 자동 테스트 102/102 Passed.
- Next.js 프로덕션 빌드 Passed.
- Docker production image에서 `/api/health`가 PostgreSQL과 800/4,000 카탈로그 count를 반환하고, `육회&locale=ja`가 `ユッケ`, 런타임 메뉴가 6개임을 확인.
- AWS CDK typecheck·테스트 2/2·offline synth Passed. 실제 AWS `cdk deploy`는 Pending.
- Supabase 원격 적재는 connection string 미제공으로 Pending.

## Supersedes

- 정적 JSON 런타임 선택은 [공식 다국어 K-food 카탈로그와 정확 일치 경계](2026-08-21-official-multilingual-kfood-catalog.md)의 정확 일치·출처 규칙은 유지한 채 저장 기술만 대체한다.
- EFS JSON 저장은 [Docker 앱을 보존하는 AWS CDK·ECS Fargate·OIDC CI/CD](2026-08-20-aws-cdk-fargate-cicd.md)의 단계적 선택을 대체한다.
- 여행자 답변의 비검증·30일 경계는 [여행자 현장 답변 이력과 비검증 경계](2026-08-21-traveler-place-answer-history.md)를 그대로 유지하며 저장소만 PostgreSQL로 옮긴다.

## Remaining Risks

- 실제 Supabase의 풀링 방식과 연결 한도, 실제 RDS 네트워크·백업·복구는 각 환경에서 추가 검증해야 한다.
- 현재 부분 문자열 검색은 데이터 규모 800/537에서 기능 검증만 했다. 데이터가 커질 때 인덱스 전략은 측정 후 결정한다.
- DB 스키마는 안전성을 보장하지 않는다. 여행자·직원 답변은 여전히 비검증 이력이며 특정 매장 레시피 확인을 대신하지 않는다.
