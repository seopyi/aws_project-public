## Refactor Plan: 카카오 장소와 관광·프랜차이즈 데이터의 정확 연결

### Current State

주변 식당 검색은 카카오가 반환한 장소를 기준으로 동작하지만, 서울관광재단 식당 데이터와 프랜차이즈 데이터에는 카카오 장소 ID가 저장되어 있지 않다.

- 서울관광재단 데이터는 식당 32,250개와 메뉴 873,117개가 적재되어 있지만 원본 기준일이 2023-01-11이고, 카카오 장소 ID·좌표·주소·전화번호가 없어 같은 장소임을 직접 증명할 공통 식별자가 없다.
- 현재 `lib/db/seoul-tourism-restaurant-repository.ts`는 검색 요청마다 상호명 후보를 만들고 `lib/seoul-tourism-restaurant-match.ts`에서 이름·지점명·자치구 점수를 계산한다. 결과는 영구 저장되지 않는다.
- 현재 SQL 후보 조회는 데이터셋 상호가 3자 이상일 때만 접두 일치를 허용한다. 따라서 데이터셋의 `설빙`과 `강남역점`을 합치면 카카오의 `설빙 강남역점`과 정확히 일치해도, 2자인 기본 상호 때문에 후보 단계에서 제외된다.
- 실제 적재 데이터에는 `설빙 강남역점`, `설빙 교대역점`, `설빙 서울선릉점` 등이 있으나 `설빙 양재역점`은 없다. 현재 카카오 검색에서 나온 세 지점은 모두 `unlinked/category-only`로 표시된다.
- 프랜차이즈 데이터는 30개 시트 3,082개 행 중 출처가 확인된 4개 브랜드 272개 메뉴만 판정 참고 자료로 사용한다. 현재는 카카오 상호 문자열에서 브랜드만 감지하며, 어느 카카오 지점을 어떤 브랜드에 연결했는지 영구 저장하지 않는다.
- UI의 `suggested`, `ambiguous`, 브랜드 참고, 카카오 장소 전용 상태가 한 화면에 섞여 있어 사용자가 “실제 이 식당의 메뉴인지”, “AI 추측인지”, “현재 판매 중인지”를 빠르게 구분하기 어렵다.
- `data/restaurant-menu-db.ts`에 카카오 장소 ID로 직접 확인된 소수 레코드가 있으며, 이 경로만 현재 `kakao-place-id` 정확 메뉴 연결로 처리된다.
- 현재 작업 트리에는 기존 사용자 변경과 앞서 수정한 카카오 검색 품질 변경이 있으므로, 관련 파일에 작은 추가 패치만 적용하고 무관한 변경을 되돌리지 않는다.

### Target State

- 카카오 장소 ID와 외부 데이터 엔터티의 검증된 연결을 PostgreSQL에 영구 저장하고 다음 검색부터 재사용한다.
- 장소 연결은 다음 두 축으로 분리한다.
  1. `place identity`: 카카오 장소와 관광 식당 또는 프랜차이즈 지점이 같은 장소인가.
  2. `menu scope/currentness`: 연결된 메뉴가 해당 지점에서 현재 판매되는 최신 메뉴인가.
- 서울관광재단 식당은 `정규화한 상호+지점명이 카카오 상호와 완전 일치`, `자치구 일치`, `후보가 유일함`을 모두 만족할 때만 자동 정확 연결한다. 느슨한 접두 일치와 동명 식당은 후보로만 남긴다.
- `설빙 강남역점`과 `설빙 교대역점`처럼 위 조건을 만족하는 결과는 정확 연결하고, 데이터셋에 없는 `설빙 양재역점`은 미연결로 유지한다.
- 프랜차이즈는 카카오 장소 상호와 브랜드 별칭이 정확히 맞는 지점을 브랜드 엔터티에 영구 연결한다. 다만 브랜드 공개표는 지점별 현재 판매 여부를 보장하지 않으므로 `지점 정확 연결 · 브랜드 메뉴 참고 · 지점 판매 미확인`으로 표시한다.
- 기존 카카오 ID 기반 자체 메뉴 DB, 관광 공공 메뉴, 프랜차이즈 공개표의 증거 수준은 유지한다. 장소가 정확히 연결되었다는 이유만으로 공공 메뉴나 브랜드 메뉴를 안전 후보로 승격하지 않는다.
- 자동 정확 연결 기준을 만족하지 못한 결과는 영구 확정하지 않는다. 후보는 `현재 장소와 미확정`으로 축소 표시하고 사용자가 현재 식당 메뉴로 오해하지 않게 한다.
- 검색 요청에서 발견된 정확 연결은 멱등적으로 저장한다. 전체 관광 식당을 한 번에 정확 연결했다고 주장하지 않으며, 선택적 배치 작업도 유일한 정확 일치만 저장하고 나머지는 검토 대상으로 남긴다.

### Affected Files

| File | Change Type | Dependencies |
|------|-------------|--------------|
| `db/migrations/009_place_data_links.sql` | create | 카카오 장소와 관광 식당·프랜차이즈 브랜드의 추가형 영구 매핑 테이블 |
| `lib/place-data-link.ts` | create | 외부 입출력 없는 정규화·정확 연결 판정 정책 |
| `lib/db/place-data-link-repository.ts` | create | 기존 링크 조회, 멱등 upsert, 충돌 방지, 카카오 스냅샷 저장 |
| `lib/db/seoul-tourism-restaurant-repository.ts` | modify | 기존 링크 우선 조회, 상호+지점명 완전 일치 후보 조회, 정확 연결 생성, 나머지 후보 유지 |
| `lib/seoul-tourism-restaurant-match.ts` | modify | `exact/suggested/ambiguous`를 분리하고 2자 브랜드도 전체 상호+지점 완전 일치 시 처리 |
| `lib/franchise-allergen-catalog.ts` | modify | 브랜드 식별 결과를 영구 지점 링크 입력으로 사용할 수 있는 명시적 계약 추가 |
| `lib/restaurant-types.ts` | modify | 장소 연결 상태·방법·확인 시각·메뉴 범위/최신성 타입 추가 |
| `lib/restaurant-recommendation.ts` | modify | 관광 정확 연결과 프랜차이즈 지점 정확 연결을 별도 상태로 표현하고 증거 능력은 유지 |
| `app/api/restaurants/recommend/route.ts` | modify | 카카오 검색 후 기존 링크 조회→정확 판정/저장→추천 조합 순서 적용 |
| `components/NearbyRestaurantExplorer.tsx` | modify | 정확 연결, 후보, 미연결 및 메뉴 최신성 경계를 명확히 표시 |
| `locales/ko.json` | modify | 정확 장소 연결·공공 메뉴 기준일·현재 판매 미확인 문구 |
| `locales/en.json` | modify | 한국어와 같은 키·보간 계약 |
| `locales/ja.json` | modify | 한국어와 같은 키·보간 계약 |
| `locales/zh.json` | modify | 한국어와 같은 키·보간 계약 |
| `scripts/db/link-kakao-place-data.ts` | create | 선택적 dry-run·재개 가능한 정확 연결 배치 작업 |
| `package.json` | modify | 명시적으로 실행하는 장소 연결 dry-run/apply 명령 추가 |
| `tests/place-data-link.test.ts` | create | 정확/후보/거부 판정과 설빙 회귀 테스트 |
| `tests/seoul-tourism-restaurant-match.test.ts` | modify | 2자 브랜드+지점, 자치구, 중복 후보, 미존재 지점 테스트 |
| `tests/restaurant-recommendation.test.ts` | modify | 장소 정확성과 메뉴 최신성/판정 능력이 섞이지 않는지 검사 |
| `tests/postgresql-schema.test.ts` | modify | 새 테이블·제약·인덱스와 멱등 저장 통합 검사 |
| `tests/ui-i18n-source.test.ts` | verify/modify if needed | 새 고객 문구가 locale JSON에만 존재하는지 검사 |
| `docs/api.md` | modify | 추천 응답의 연결 상태, 연결 방법, 메뉴 범위 계약 기록 |
| `docs/decision_log/2026-08-25-persistent-kakao-place-data-links.md` | create after implementation | 기존 후보 전용 결정의 한계와 새 영구 정확 연결 결정 기록 |
| `docs/decision_log/README.md` | modify after implementation | 새 결정 기록 링크 |

### Data Model

`place_data_links`는 기존 관광·메뉴 테이블을 수정하거나 삭제하지 않는 추가형 테이블로 만든다.

- `kakao_place_id`: 카카오 장소의 안정 식별자.
- `target_type`: `seoul-tourism-restaurant` 또는 `franchise-brand`.
- `target_id`: 관광 데이터의 `source_restaurant_id` 또는 프랜차이즈 `brand_id`.
- `link_status`: 자동 기준으로 확정한 `auto-exact`와 향후 검토자가 확정할 `manual-confirmed`.
- `match_method`: `name-branch-district-exact`, `brand-alias-exact`, `manual`.
- `match_signals`: 판정에 사용한 정규화 상호·지점·자치구 등 감사 가능한 JSON.
- 카카오 상호·카테고리·주소·도로명주소·전화번호·좌표 스냅샷.
- 데이터 원본 버전과 `first_seen_at`, `last_seen_at`, `confirmed_at`.
- 동일 카카오 장소와 동일 대상 유형은 하나의 활성 연결만 허용한다. 한 프랜차이즈 브랜드에는 여러 카카오 지점이 연결될 수 있다.
- 후보·동명·미연결은 확정 테이블에 양성 링크로 저장하지 않는다. 필요하면 후속 단계에서 별도 검토 큐를 추가하며, 이번 변경에서 후보를 확정 데이터처럼 남기지 않는다.

### Execution Plan

#### Phase 1: Exact-match Contract and Regression Tests

- [ ] Step 1.1: 장소 동일성과 메뉴 현재성/지점 판매 여부를 별도 타입과 필드로 정의한다.
- [ ] Step 1.2: 관광 식당 자동 확정 조건을 `상호+지점 완전 일치`, `자치구 일치`, `유일 후보`로 고정한다.
- [ ] Step 1.3: 기본 상호 길이 제한 대신 전체 상호+지점명을 비교해 `설빙 강남역점`, `설빙 교대역점`을 처리한다.
- [ ] Step 1.4: `설빙 양재역점`, 자치구 불일치, 같은 상호·지점의 복수 행, 느슨한 접두 일치는 확정하지 않는 테스트를 먼저 만든다.
- [ ] Step 1.5: 프랜차이즈 브랜드 별칭 정확 일치와 음식점 카테고리 조건을 정의하되, 지점 메뉴 판매 확인과 분리한다.
- [ ] Verify: `tests/place-data-link.test.ts`와 `tests/seoul-tourism-restaurant-match.test.ts`가 정확/비정확 경계를 재현한다.

#### Phase 2: Persistent Link Schema and Repository

- [ ] Step 2.1: `009_place_data_links.sql`에 추가형 테이블, 유일성 제약, 대상 조회 인덱스를 만든다.
- [ ] Step 2.2: 카카오 장소 ID 묶음의 기존 연결을 한 번에 읽는 저장소 함수를 만든다.
- [ ] Step 2.3: 정확 기준을 만족한 링크만 트랜잭션 내 멱등 upsert하고, 같은 카카오 장소·대상 유형의 다른 확정 대상과 충돌하면 덮어쓰지 않고 오류/미확정으로 처리한다.
- [ ] Step 2.4: 마지막 관측 시각과 카카오 스냅샷은 갱신하되 최초 확인 시각과 판정 근거는 보존한다.
- [ ] Verify: migration을 두 번 실행해도 안전한지, 같은 링크 재저장, 충돌 링크 거부, 한 브랜드의 복수 지점을 PostgreSQL 통합 테스트로 확인한다.

#### Phase 3: Tourism and Franchise Resolution Flow

- [ ] Step 3.1: 검색 결과의 기존 영구 링크를 먼저 조회하고, 연결된 관광 식당의 메뉴 미리보기를 직접 가져온다.
- [ ] Step 3.2: 아직 연결되지 않은 카카오 장소만 관광 후보 검색과 정확 판정을 수행한다.
- [ ] Step 3.3: 자동 정확 판정된 관광 식당을 저장한 뒤 `seoul-tourism-exact`로 반환한다. 후보는 기존 `suggested/ambiguous` 상태를 유지하되 확정과 시각적으로 분리한다.
- [ ] Step 3.4: 출처가 있는 4개 프랜차이즈 브랜드의 카카오 지점을 `franchise-branch-exact`로 저장하고 재사용한다.
- [ ] Step 3.5: 자체 `RESTAURANT_MENU_DB_BY_KAKAO_ID`가 있는 경우 가장 강한 기존 정확 메뉴 연결을 우선한다.
- [ ] Step 3.6: 데이터베이스 오류가 검색 전체를 거짓 성공시키지 않게 기존 API 오류 계약과 운영 로그를 유지한다.
- [ ] Verify: 같은 검색을 반복했을 때 첫 요청만 링크를 만들고 다음 요청은 저장된 링크를 재사용하는지 API/통합 테스트로 검사한다.

#### Phase 4: Honest UI and API Contract

- [ ] Step 4.1: 관광 정확 연결은 `장소 정확 연결 · 서울관광재단 공공 메뉴 · 2023 기준 · 현재 판매 미확인`으로 표시한다.
- [ ] Step 4.2: 프랜차이즈 정확 연결은 `브랜드 지점 정확 연결 · 공식 공개표 참고 · 이 지점 판매 미확인`으로 표시한다.
- [ ] Step 4.3: 관광 후보는 `동명 식당 후보 · 현재 장소와 미확정`으로 표시하고 메뉴를 기본 접힘 상태로 두거나 현재 식당 메뉴 영역과 분리한다.
- [ ] Step 4.4: 각 상태에 `연결 근거`, `데이터 출처`, `기준일`, `판정 가능 범위`를 짧은 고정 순서로 노출한다.
- [ ] Step 4.5: 모든 고객 문구를 네 locale 파일에 같은 키로 추가하고 소스 내 하드코딩을 피한다.
- [ ] Verify: 정확 연결이 있어도 `public-menu-only`나 지점 판매 미확인 브랜드 메뉴가 후보 메뉴 수를 만들거나 안전 배지를 받지 않는지 테스트하고 모바일 UI를 확인한다.

#### Phase 5: Controlled Backfill

- [ ] Step 5.1: 전체 데이터에 공유 식별자가 없다는 한계를 유지한 채, `상호+지점+서울 자치구`로 카카오를 조회하는 선택적 배치 스크립트를 만든다.
- [ ] Step 5.2: 기본 모드는 `dry-run`으로 하고 `--apply`를 명시한 경우에만 정확·유일 일치를 저장한다.
- [ ] Step 5.3: 시작 위치/마지막 처리 ID를 받아 재개할 수 있게 하고 API 호출 간격·페이지 수·최대 처리량을 제한한다.
- [ ] Step 5.4: exact/ambiguous/no-match/error 수와 예시를 출력하며, 정확률을 측정하지 않은 상태에서 전체 연결 완료를 주장하지 않는다.
- [ ] Verify: 소량 dry-run에서 `설빙 강남역점`, `설빙 교대역점`, `설빙 양재역점`의 기대 상태를 확인한 뒤 승인된 범위에서만 apply 한다.

#### Phase 6: Final Verification and Decision Record

- [ ] Step 6.1: 새 migration을 적용하고 스키마·저장소 통합 테스트를 실행한다.
- [ ] Step 6.2: 라이브 카카오 `설빙` 검색에서 강남역점·교대역점은 관광 정확 연결, 데이터셋에 없는 양재역점은 미연결인지 확인한다.
- [ ] Step 6.3: 프랜차이즈 검색에서 지점 연결은 재사용되지만 메뉴 현재 판매 여부가 미확인으로 남는지 확인한다.
- [ ] Step 6.4: 전체 타입 검사, 테스트, 프로덕션 빌드, diff whitespace 검사를 실행한다.
- [ ] Step 6.5: 구현과 검증 결과를 기존 후보 매칭 결정 기록과 교차 연결한 새 engineering decision log에 남긴다.
- [ ] Verify: 아래 최종 명령의 실제 결과와 연결 건수(exact/ambiguous/no-match)를 기록하며 측정하지 않은 정확도는 쓰지 않는다.

최종 검증 명령:

- `npm run typecheck`
- `npm test`
- `npm run db:migrate`
- `npm run db:test`
- `npm run build`
- `npm run db:link:places -- 설빙`
- `git diff --check`

### Rollback Plan

If something fails:

1. 현재 작업 트리의 기존 변경을 보호하기 위해 `git reset`, `git checkout --`, 전체 파일 덮어쓰기를 사용하지 않는다.
2. 새 DB 변경은 추가형 `place_data_links` 테이블만 사용하고 기존 관광 식당·메뉴·프랜차이즈 데이터를 변경하거나 삭제하지 않는다.
3. 추천 흐름은 영구 링크가 없으면 기존 후보 매칭으로 폴백한다. 문제가 생기면 새 저장소 호출만 작은 역패치로 제거하고 테이블은 읽지 않는 상태로 둘 수 있다.
4. 자동 연결은 upsert 전 정확 기준과 충돌 제약을 모두 통과해야 한다. 잘못 연결된 개별 행은 대상 카카오 ID와 target을 먼저 조회·기록한 뒤 명시적으로 비활성화하거나 삭제한다.
5. 배치 작업은 기본 dry-run이고 처리량 제한과 재개 지점을 사용한다. 라이브 카카오 API 장애나 호출 제한 발생 시 저장 없이 중단한다.
6. UI 새 상태가 문제를 만들면 데이터 링크는 보존하고 새 배지/문구 분기만 되돌릴 수 있게 타입 계산과 표현을 분리한다.

### Risks

- 관광 데이터 원본에 주소·전화·좌표·카카오 ID가 없으므로 모든 32,250개 식당을 자동으로 정확 연결하는 것은 불가능하다. 이번 변경은 검증 신호가 충분한 행만 연결하고 나머지를 솔직히 미확정으로 남긴다.
- 2023 공공 메뉴는 장소가 정확히 같아도 현재 영업·가격·판매 메뉴·재료·알레르기 정보를 보장하지 않는다. 장소 정확 연결과 안전/최신성 주장을 분리해야 한다.
- 같은 자치구 안에 동일 상호와 동일 지점명이 중복될 수 있다. 후보가 하나가 아니면 자동 확정하지 않는다.
- 카카오 상호나 지점명이 변경될 수 있다. 카카오 장소 ID를 기본 키로 사용하고 스냅샷 변경은 마지막 관측 정보로만 기록하며 대상 연결을 조용히 바꾸지 않는다.
- 프랜차이즈 별칭의 부분 문자열 검사는 오탐 가능성이 있다. 정규화한 브랜드 별칭과 상호 토큰 경계, 음식점 카테고리를 함께 확인한다.
- 검색 POST 안에서 DB 쓰기가 추가되므로 지연과 장애 면적이 늘어난다. 묶음 조회·소수 exact upsert·멱등 제약으로 왕복을 제한하고 실제 시간을 측정한다.
- 라이브 카카오 배치는 API 쿼터와 서비스 약관의 영향을 받는다. 호출량을 제한하고, 대량 실행 전 현재 정책과 키 쿼터를 확인한다.
- 기존 결정 기록은 후보를 영구 확정하지 않는 방향이었다. 이번 변경은 모호한 후보를 확정하는 것이 아니라 더 엄격한 정확 조건을 통과한 연결만 영구화하는 것으로 차이와 트레이드오프를 명시해야 한다.
