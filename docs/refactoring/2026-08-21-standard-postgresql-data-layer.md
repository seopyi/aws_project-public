## Refactor Plan: 표준 PostgreSQL 데이터 계층 전환

### Current State

- 공식 한식 800개, 5개 로케일 번역, 레시피 537개, 연결 재료 5,933개는 `data/generated/kfood-catalog.json`을 애플리케이션 번들에서 직접 읽는다.
- 메뉴, 질문, 여행자 현장 답변은 `lib/store.ts`가 `runtime/state.json`을 읽고 임시 파일 rename 방식으로 저장한다.
- `/api/kfood/catalog`는 메모리 배열을 검색하며, 관련 테스트도 JSON 모듈을 직접 불러온다.
- Docker Compose에는 Next.js 컨테이너만 있고 DBMS가 없다.
- AWS CDK는 DynamoDB와 EFS를 생성하지만 PostgreSQL은 없으며, 현재 앱은 EFS의 JSON 상태만 사용한다.
- 작업 트리는 다른 기능 변경이 많이 포함된 상태이므로 기존 변경을 덮어쓰지 않고 데이터 계층 파일만 좁게 수정해야 한다.

### Target State

- 스키마와 마이그레이션은 Supabase 전용 API가 아닌 표준 PostgreSQL SQL로 관리한다.
- 개발·발표 환경은 `DATABASE_URL`로 Supabase PostgreSQL 또는 로컬 PostgreSQL에 연결한다.
- 운영 확장 시 같은 마이그레이션과 저장소 구현을 AWS RDS PostgreSQL에 적용하고 연결 문자열만 교체한다.
- 공식 메뉴, 로케일별 번역, 레시피, 재료는 관계형 테이블로 정규화한다.
- 기존 메뉴·질문·현장 답변도 PostgreSQL 테이블로 옮겨 `runtime/state.json` 의존성을 제거한다.
- JSON 카탈로그는 런타임 DB가 아니라 재현 가능한 시드 입력과 감사용 스냅샷으로만 남긴다.
- DB 연결이나 마이그레이션이 실패하면 JSON으로 조용히 폴백하지 않고 명시적인 설정 오류 또는 503을 반환한다.
- Supabase Table Editor/SQL Editor나 일반 PostgreSQL GUI에서 언어별 메뉴와 재료를 바로 확인할 수 있다.

### Affected Files

| File | Change Type | Dependencies |
|------|-------------|--------------|
| `package.json`, `package-lock.json` | modify | `pg` 드라이버, DB migrate/seed/test 명령 |
| `.env.example` | modify | `DATABASE_URL`, SSL/풀 설정 계약 |
| `compose.yaml` | modify | 로컬 PostgreSQL 서비스, healthcheck, 앱 의존성 |
| `Dockerfile` | modify | `DATA_FILE` 제거, DB 연결 기반 런타임 |
| `db/migrations/001_initial_postgresql.sql` | create | 모든 저장소 구현의 선행 스키마 |
| `lib/db/pool.ts` | create | 서버 전용 연결 풀과 설정 검증 |
| `lib/db/catalog-repository.ts` | create | 공식 메뉴·번역·레시피 조회 |
| `lib/db/runtime-repository.ts` | create | 메뉴·질문·현장 답변 CRUD와 트랜잭션 |
| `lib/kfood-catalog.ts` | modify | 동기 JSON 검색에서 비동기 PostgreSQL 조회·로케일 매핑으로 전환 |
| `lib/store.ts` | modify | 파일 I/O 파사드에서 PostgreSQL 저장소 파사드로 전환 |
| `app/api/kfood/catalog/route.ts` | modify | 비동기 DB 조회, 연결 실패 503, 메타 조회 |
| `app/api/health/route.ts` | modify | DB 연결 상태를 포함한 health 응답 |
| `scripts/migrate-postgres.ts` | create | SQL 마이그레이션 적용 및 이력 관리 |
| `scripts/seed-kfood-postgres.ts` | create | 생성 JSON을 트랜잭션·upsert로 관계형 테이블에 적재 |
| `scripts/seed-runtime-postgres.ts` | create | 기존 데모 메뉴를 빈 DB에 재현 가능하게 적재 |
| `tests/kfood-catalog.test.ts` | modify | 순수 로케일/매핑 테스트와 DB 통합 테스트 분리 |
| `tests/kfood-catalog-api.test.ts` | modify | 테스트 PostgreSQL을 사용한 API 계약 검증 |
| `tests/place-report-api.test.ts` | modify | 임시 JSON 파일 대신 테스트 DB 트랜잭션 사용 |
| `tests/postgresql-schema.test.ts` | create | 제약조건, FK, locale, idempotent seed 검증 |
| `infra/lib/application-stack.ts` | modify | ECS에 서버 전용 `DATABASE_URL` Secret 주입 지점 준비; RDS 자체 생성은 별도 운영 단계 |
| `infra/test/infrastructure.test.ts` | modify | DB Secret과 ECS secret injection 계약 검증 |
| `README.md`, `docs/api.md`, `docs/requirements.md`, `infra/README.md` | modify | 실행·조회·장애·Supabase→RDS 이전 절차 |
| `docs/decision_log/2026-08-21-standard-postgresql-data-layer.md` | create | 기존 JSON 결정을 대체하는 근거와 검증 기록 |
| `docs/decision_log/README.md` | modify | 새 결정 기록 인덱스와 이전 결정 교차 링크 |

### Execution Plan

#### Phase 1: 계약, 스키마, 개발 환경

- [ ] Step 1.1: 코드 작성 전에 `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md`, 환경변수 및 self-hosting 가이드를 읽고 Next.js 16 서버 런타임 제약을 확인한다.
- [ ] Step 1.2: `official_menus`, `menu_translations`, `recipes`, `recipe_ingredients`, `catalog_imports`, `menus`, `questions`, `place_reports`, `schema_migrations` 테이블을 `001_initial_postgresql.sql`에 정의한다.
- [ ] Step 1.3: `menu_translations`는 `(menu_id, locale)` PK와 5개 locale CHECK를 사용하고, `recipes.official_menu_id`는 nullable FK로 둔다.
- [ ] Step 1.4: 복잡한 데모 메뉴의 문화 가이드·출처·검증 질문은 PostgreSQL `jsonb`에 보존하되 검색·관계·만료에 필요한 필드는 일반 컬럼으로 분리한다.
- [ ] Step 1.5: `place_reports`에 `(place_id, question_id, reporter_hash)` unique 제약과 `expires_at` 인덱스를 둔다.
- [ ] Step 1.6: `pg` 연결 풀을 서버 전용 모듈로 만들고 `DATABASE_URL` 누락을 즉시 오류로 처리한다. Supabase/RDS 차이는 URL과 SSL 설정에만 둔다.
- [ ] Step 1.7: Compose에 로컬 PostgreSQL과 영속 volume을 추가하고 DB healthcheck 뒤 앱이 시작되게 한다. PostgreSQL major version은 실제 Supabase 프로젝트와 맞춘다.
- [ ] Verify: 빈 로컬 DB에 migration을 두 번 실행해 두 번째 실행이 변경 없이 성공하고, 테이블·PK·FK·CHECK가 존재하는지 SQL로 확인한다.

#### Phase 2: 실제 카탈로그 적재와 조회 전환

- [ ] Step 2.1: 기존 `kfood-catalog.json`을 읽어 source hash, 공식 메뉴 800개, 번역 4,000개, 레시피 537개, 재료 5,933개를 한 트랜잭션으로 upsert하는 시드 스크립트를 만든다.
- [ ] Step 2.2: 시드 재실행 시 중복이 생기지 않고 입력 스냅샷과 DB count가 정확히 일치하게 한다.
- [ ] Step 2.3: `lib/kfood-catalog.ts`의 로케일 정규화와 응답 매핑은 유지하고, 검색 원천만 parameterized SQL repository로 교체한다.
- [ ] Step 2.4: 정확 이름 일치 우선, 공식 번역 연결, 미연결 레시피의 한국어 `review-needed` 폴백 계약을 SQL 조회에서도 유지한다.
- [ ] Step 2.5: `/api/kfood/catalog`가 PostgreSQL을 조회하도록 바꾸고 DB 장애 시 503과 명시적 오류 코드를 반환한다.
- [ ] Verify: 800/4,000/537/5,933 count, `육회 → Beef Tartare/ユッケ/生拌牛肉`, 미연결 `나물비빔밥 → ko fallback`을 DB와 API 양쪽에서 확인한다.

#### Phase 3: 변경 데이터 저장소 전환

- [ ] Step 3.1: `lib/store.ts`의 공개 함수 시그니처는 유지하면서 내부를 PostgreSQL repository 호출로 교체해 기존 API 호출부 변경을 최소화한다.
- [ ] Step 3.2: 메뉴 스캔 교체 저장, 질문 중복 방지, 답변과 메뉴 검증 갱신을 DB 트랜잭션과 row lock으로 묶는다.
- [ ] Step 3.3: 여행자 현장 답변의 동일 브라우저·동일 질문 upsert와 30일 만료 집계를 SQL unique 제약과 WHERE 조건으로 구현한다.
- [ ] Step 3.4: 데모 초기 상태는 빈 DB일 때만 seed하며 `/api/demo/reset`은 명시적인 데모 데이터 재적재 트랜잭션으로 바꾼다.
- [ ] Verify: 질문 생성→답변→메뉴 갱신 왕복, 동일 현장 답변 upsert, 상충 답변 집계, 만료 제외를 실제 PostgreSQL 통합 테스트로 확인한다.

#### Phase 4: 테스트, 운영 연결, 문서 정리

- [ ] Step 4.1: 순수 단위 테스트는 외부 DB 없이 유지하고, DB 통합 테스트는 격리된 테스트 DB와 트랜잭션 rollback을 사용한다.
- [ ] Step 4.2: `npm run db:migrate`, `npm run db:seed`, `npm run db:test` 명령을 추가하고 CI에서 PostgreSQL service container로 실행한다.
- [ ] Step 4.3: health API와 배포 smoke test에 DB `SELECT 1` 및 catalog count 확인을 추가한다.
- [ ] Step 4.4: AWS Secrets Manager의 전용 DB secret을 ECS `DATABASE_URL`에 주입하는 계약을 CDK에 추가한다. 실제 RDS 생성은 비용·네트워크·백업 정책을 정한 후 별도 단계로 둔다.
- [ ] Step 4.5: JSON 런타임 폴백과 `DATA_FILE` 사용을 제거한다. 생성 카탈로그 JSON과 import 스크립트는 seed 원본으로 보존한다.
- [ ] Step 4.6: Supabase에서는 표준 connection string만 사용하고 Auth, Realtime, Data API, provider-specific schema에는 의존하지 않는다고 문서화한다.
- [ ] Step 4.7: 기존 JSON 카탈로그 결정 기록을 삭제하지 않고 새 PostgreSQL 결정 기록에서 대체되었음을 교차 링크한다.
- [ ] Verify: `npm run check`, `npm run db:test`, `npm run build`, `npm run infra:check`, `npm run infra:synth`, Docker Compose healthcheck, 브라우저 API 조회를 모두 실행한다.

### Rollback Plan

If something fails:

1. Phase 1~2 동안 기존 `data/generated/kfood-catalog.json`과 JSON 검색 구현을 삭제하지 않고 별도 파일로 보존한다. PostgreSQL count/API 계약 검증이 끝나기 전에는 런타임 전환을 완료하지 않는다.
2. 카탈로그 조회 전환이 실패하면 repository wiring만 이전 JSON 구현으로 되돌리고, 생성한 DB 테이블은 삭제하지 않아 조사 데이터를 보존한다. 자동 폴백은 넣지 않는다.
3. 변경 데이터 전환이 실패하면 `runtime/state.json`을 읽기 전용 백업으로 보존하고 `lib/store.ts` wiring을 되돌린다. DB와 JSON 양쪽에 동시에 쓰는 dual-write는 불일치 위험 때문에 사용하지 않는다.
4. 원격 Supabase 적재 실패 시 로컬 PostgreSQL에서 schema/seed/API 검증을 계속하고, 원격 연결 문자열이나 네트워크 문제가 해결된 뒤 동일 migration과 seed를 다시 실행한다.
5. AWS Secret/CDK 변경 실패 시 애플리케이션 DB 전환과 분리해 되돌리고, Supabase 개발 환경 검증 결과는 유지한다.

### Risks

- Supabase 프로젝트와 `DATABASE_URL`이 아직 제공되지 않아 원격 적재 검증은 Pending이다. 로컬 PostgreSQL로 동일 스키마를 먼저 검증할 수 있다.
- 현재 작업 트리에 많은 미커밋 변경이 있어 파일 단위 덮어쓰기나 대규모 포맷팅을 피해야 한다.
- PostgreSQL major version과 SSL/connection pool 방식이 Supabase 프로젝트 설정과 AWS RDS 목표 버전에 맞아야 한다.
- 4,000개 번역과 다국어 부분 문자열 검색은 현재 규모에서는 `ILIKE`로 충분하지만, 데이터가 크게 늘면 별도 검색 인덱스 전략이 필요하다. 성능 향상은 측정 전까지 주장하지 않는다.
- ECS에서 외부 Supabase로 연결할 때 연결 수와 네트워크 지연이 생길 수 있어 제한된 pool과 timeout이 필요하다.
- RDS를 지금 바로 생성하면 NAT/VPC subnet, 비용, 백업, Secret rotation 범위가 커진다. 이번 전환은 표준 PostgreSQL 호환성과 Secret 주입 지점까지 검증하고 실제 RDS provisioning은 별도 승인 대상으로 둔다.
- 공개 배포 전 공공데이터 이용 조건과 Supabase 프로젝트의 접근 제어·백업 정책을 확인해야 한다.

### Implementation Status · 2026-08-21

- 구현 완료: 표준 SQL migration, `pg` repository, 카탈로그·런타임 저장소 전환, Compose PostgreSQL, 멱등 seed, health 503, CI service DB, RDS CDK와 Secrets Manager 주입.
- 검증 완료: PostgreSQL 16.15에서 800/4,000/537/5,933행, DB 통합 테스트 5/5, 애플리케이션 검사, production build, Docker production health/API, CDK 테스트.
- 원래 계획보다 확장한 부분: RDS를 연결 지점만 준비하지 않고 private isolated subnet의 실제 CDK 리소스로 정의했고, 사용하지 않게 된 EFS·DynamoDB 정의를 제거했다.
- 외부 검증 Pending: Supabase connection string이 없어 원격 적재는 수행하지 않았고, AWS 계정 배포도 비용이 발생하므로 실행하지 않았다.
