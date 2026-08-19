# 메뉴젠 주 근거와 WHO/IUIS 상세 분리

## Problem

기존 엔진은 NEIS 급식 메뉴의 알레르겐 표기 빈도를 음식 수준 근거로 사용했다. 사용자는 농촌진흥청 국립식량과학원 메뉴젠 음식·재료 XML을 새 주 근거로 지정하고, C002를 보조로 낮추며, WHO/IUIS를 표준·상세 정보로 사용하도록 요구를 변경했다.

## Evidence

- 공공데이터포털 공식 페이지는 메뉴젠 API가 음식명으로 음식코드, 음식명, 중량, 중첩 재료, 알레르기 정보를 XML로 제공한다고 명시한다.
- 2026-08-19 재확인한 “음식 및 재료 정보” 공식 Base URL은 `apis.data.go.kr/1390803/AgriFood/FdFood1`, 기능 경로는 `getKoreanFoodFdFoodList1`이다. Base URL만 호출하면 `NO_OPENAPI_SERVICE_ERROR`를 반환하므로 기능 경로를 붙여야 한다.
- 키 없는 엔드포인트 호출에서 HTTP 401과 XML `SERVICE_KEY_IS_NULL`을 관찰해 XML 오류 본문도 파싱해야 함을 확인했다.
- WHO/IUIS 공식 다운로드 페이지는 base allergen CSV를 무료로 제공하고 출처 인용을 요청한다. CSV 헤더의 `AllergenID`, `Name`, `BioNames`, `MolecularMass`, `Species`, `DateUpdated`를 관찰했다.
- WHO/IUIS `Gal d 1`, `Bos d 4` 공식 상세 페이지에서 단백질명, 생화학명, 분자량, 종, 갱신일과 레코드 URL 구조를 확인했다.
- 사용자가 제공한 WHO/IUIS joint table은 1,638행, 표준 allergen 1,161개, isoallergen/variant 이름 1,624개이며 개인 환자 레코드가 아니라 등록 단백질과 연구 근거의 결합 테이블이다.
- 사용자 메모의 키를 값 비노출 방식으로 로컬 `.env`에 적용했다. 메뉴젠은 실제 키로 HTTP 200, `result_Code=200`, 음식 20건과 `food_List`를 반환했다. C002는 키를 인식하고 서버에 도달했지만 제공기관이 `ERROR-503`을 반환했다.

## Goal

음식의 재료 존재 가능성을 설명하는 데이터와 알레르겐 단백질의 국제 표준명을 역할별로 분리하고, 각 외부 데이터가 증명하지 못하는 범위를 UI와 API에 보존한다.

## Requirements

- 메뉴젠 음식·재료 XML을 음식 수준의 주 근거로 사용한다.
- C002는 가공제품 신고 사례라는 보조 역할만 갖고 낮은 가중치를 사용한다.
- WHO/IUIS 정보는 결과의 표준 단백질 상세만 보강하며 발생 점수에 포함하지 않는다.
- 고객 프로필 선택은 실제 식품명에서 끝낸다. WHO/IUIS 단백질·아이소알레르겐은 판정 표준화와 상세 근거에만 사용하며 일반 선택 화면에는 노출하지 않는다.
- 이전 버전에서 저장한 WHO/IUIS 상세 선택은 부모 식품군 보호를 유지하도록 계속 판정하되, 신규 전문 단백질 선택 UI는 제공하지 않는다.
- 모바일 기본 화면은 모든 식품 분류를 접어 두고, 같은 분류를 다시 누르면 닫히며 한 번에 한 분류만 펼친다. 검색은 접힘 상태와 무관하게 전체 식품을 찾는다.
- `주요 식품`도 상위 공식명에서 끝내지 않고 난류·유제품·생선·갑각류·육류·오징어·조개류의 실제 재료 단위로 선택한다. 세부 재료 선택은 식약처 부모 분류를 자동 적용하며 보호 범위를 좁히지 않는다.
- 유효한 4일 저장 프로필을 복원한 경우에는 스캔 뒤 조건 입력 단계를 생략하고, 그 프로필로 판정한 결과로 바로 이동한다. 결과 화면에는 판정에 실제 적용한 알레르기와 식이 조건을 쉬운 한국어 식품명으로 표시한다.
- 견과·곡류뿐 아니라 난류·우유·고등어·게·새우·육류·오징어·조개류도 실제 식품 선택과 WHO/IUIS 내부 근거에 연결한다. 비단백질인 아황산류는 상세 없음으로 유지한다.
- 결과 메뉴 카드의 `피하는 게 좋아요` 옆에는 상세 화면을 열기 전에 이해할 수 있도록 첫 핵심 원인을 `오징어 포함` 또는 `채식 조건과 충돌`처럼 짧게 표시한다.
- 식약처 19종 taxonomy를 사용자용 판정 분류로 계속 사용한다.
- 음식에 존재할 수 있는 알레르겐과 사용자가 실제로 피해야 하는 알레르겐을 같은 경고 등급으로 표시하지 않는다.
- 키와 키가 포함된 전체 요청 URL을 응답·로그·클라이언트 번들에 노출하지 않는다.
- 외부 장애에서도 역할이 표시된 fixture/snapshot으로 흐름을 재현한다.

## Alternatives

1. 메뉴젠 알레르기 문자열만 그대로 노출: 구현은 단순하지만 19종 정규화, 복합재료, 출처 결합이 약하다.
2. WHO/IUIS 단백질 항목도 점수 근거로 사용: 상세 정보가 많아 보이지만 단백질 DB의 존재가 해당 음식 재료의 존재를 뜻하지 않아 의미가 뒤섞인다.
3. 메뉴젠·Ingredient DB·C002로 발생 근거를 만들고 WHO/IUIS는 비점수형 상세로 분리: 데이터 의미와 안전 경계를 테스트할 수 있다.

## Decision

세 번째 안을 선택했다. 메뉴젠 XML의 음식별 `food_List`와 알레르기 정보를 최대 신뢰도 .95의 주 근거로 정규화한다. C002는 .42의 제품 사례 보조 근거로 제한한다. WHO/IUIS는 공식 base allergen CSV를 메모리 캐시해 판정 후 `standardDetails`에 붙이며 점수 함수에는 전달하지 않는다. 사용자가 제공한 joint table은 식약처 19종과 연결되는 필드만 축약해 136개 단백질·187개 아이소알레르겐 snapshot으로 만들고, 대용량 서열은 제외했다. 프로필에는 부모 식품군, 단백질명, 선택한 isoallergen 이름을 함께 저장하며 서버 판정은 상세 항목의 부모를 항상 유효 알레르기로 합친다.

결과 UI는 `원재료 포함 근거`와 `내 알레르기 충돌`을 별도 단계로 계산한다. 프로필과 겹치는 finding만 펼친 개인 경고로 올리고, 선택하지 않은 finding은 `내 알레르기 경고 아님`이라고 표시한 접힌 참고 영역에 둔다. 엔진 score는 개인 위험 확률이 아니므로 UI 명칭을 `근거 점수`로 제한한다. 알레르기 미설정이면서 매장 검증된 메뉴는 `현재 설정 기준 안심하고 고를 수 있는 후보`로 표시하되 레시피 변경과 교차오염 안내는 분석 한계 영역에 유지한다.

프로필 UI는 식품 우선 원칙을 적용한다. 단백질 수, WHO 코드, `검사 결과지 상세 (선택)`을 일반 고객 화면에서 모두 제거한다. WHO/IUIS 레코드는 판정 엔진과 메뉴 근거 패널에서만 유지하고, 이전에 저장된 상세 프로필은 호환 판정한다. 모바일 완료 버튼은 `sticky`를 제거해 아직 선택하지 않은 공식 식품과 식이 조건을 덮지 않도록 한다.

식품 분류는 단일 선택 아코디언으로 정리한다. 초기 상태에는 상세 카드를 렌더링하지 않고, 선택한 탭을 다시 누르면 `null` 상태로 돌아가 닫힌다. 난류·유제품·육류·수산물도 별도의 `주요 식품` 탭에 넣으며, 검색어가 있으면 분류 탭을 숨기고 확장 식품과 공식 식품을 함께 검색한다. 식품 선택만으로 검사 상세를 자동으로 열지 않는다.

`주요 식품` 아래에는 난류·유제품, 생선·갑각류, 육류, 오징어·조개류, 기타의 두 번째 아코디언을 둔다. 달걀·메추리알·치즈·버터·꽃게·흰다리새우·새우젓·햄·베이컨·굴·홍합·바지락 등 실제 재료 ID를 `foodAllergens`에 저장하고 각각의 식약처 부모 분류를 함께 유지한다. `전체` 재료를 선택하면 같은 부모의 세부 선택을 대체하고, 세부 재료를 선택하면 `전체` 선택을 해제한다. 같은 동물에서 유래하는 난류/닭고기와 우유/쇠고기는 WHO/IUIS 단백질 이름 허용 목록으로 분리한다. 결과 카탈로그는 실제 식품·재료 81종, 단백질 219개, 아이소알레르겐 314개다.

스캔 흐름은 브라우저에서 복원 또는 저장이 확인된 프로필만 재사용한다. 스캔 응답의 메뉴 배열을 기존 `profile`과 함께 판정 API에 직접 전달한 뒤 결과 단계로 이동한다. 저장 정보가 없거나 만료·삭제·손상된 경우에는 조건 선택 단계를 유지한다. 결과 요약은 세부 식품과 부모 공식 분류의 중복을 제거하고 `알레르기`와 `식이 조건`을 각각 짧은 칩으로 표시하며, 선택이 없으면 `없음`을 명시한다.

메뉴 카드의 제외 이유는 판정 결과와 현재 프로필을 함께 사용해 만든다. 알레르기 재료 충돌을 먼저 찾아 `오징어 포함`처럼 표시하고, 해당 충돌이 없으면 `채식 조건과 충돌` 같은 식이 원인을 표시한다. 저장된 구버전 전문 단백질 이유는 `선택한 알레르기와 충돌`로 단순화한다.

## Trade-offs

- 메뉴젠은 급식 표본보다 재료를 직접 제공하지만 여전히 표준 음식 데이터이고 식당별 레시피가 아니다.
- WHO/IUIS CSV 동기화는 최신 표준명을 제공하지만 공식 사이트의 봇 방어·가용성에 영향을 받는다.
- 내장 joint-table snapshot은 식약처 19종에 연결되는 전체 단백질·아이소알레르겐을 안정적으로 제공하지만 원본 갱신 시 다시 생성해야 한다.
- Allergenicity 문구는 환자 집단 연구 근거이지 현재 사용자의 진단이나 개인 위험 확률이 아니다.
- 공공데이터포털에 표시된 메뉴젠 이용허락은 공공누리 제4유형이므로 상용화 전 제공기관 확인이 필요하다.
- 현재 점수는 임상 확률이 아니며 실측 calibration은 Not measured.
- 초록색 안내는 현재 프로필과 저장된 매장 검증 정보에 한정되며 무알레르기·무교차오염을 보증하지 않는다.

## User Contribution

사용자가 메뉴젠 XML 엔드포인트와 키를 사용할 계획, C002의 보조 역할, WHO/IUIS의 표준·상세 역할을 명확히 정했다.

## AI Assistance

AI가 공식 문서와 응답 형태를 조사하고 XML 파서, API 클라이언트, WHO/IUIS CSV 동기화·snapshot, 근거 엔진 역할 분리, UI, 테스트와 문서를 구현했다.

## Implementation

- 메뉴젠 fixture: [../../data/fixtures/menugen.ts](../../data/fixtures/menugen.ts)
- 메뉴젠 XML client/parser: [../../lib/integrations/rda-menugen.ts](../../lib/integrations/rda-menugen.ts)
- WHO/IUIS 매핑·snapshot: [../../data/who-iuis.ts](../../data/who-iuis.ts)
- WHO/IUIS CSV client: [../../lib/integrations/who-iuis.ts](../../lib/integrations/who-iuis.ts)
- joint table 축약기: [../../scripts/import-who-iuis-jointtable.ts](../../scripts/import-who-iuis-jointtable.ts)
- 생성된 상세 카탈로그: [../../data/generated/who-iuis-detailed.json](../../data/generated/who-iuis-detailed.json)
- 프로필용 WHO/IUIS 목록 API: [../../app/api/allergens/iuis/route.ts](../../app/api/allergens/iuis/route.ts)
- 식품 우선 알레르기 선택 UI: [../../components/FoodAllergenPicker.tsx](../../components/FoodAllergenPicker.tsx)
- 메뉴 카드용 짧은 판정 이유: [../../lib/menu-verdict-display.ts](../../lib/menu-verdict-display.ts)
- 상세 선택 안전 판정: [../../lib/judge.ts](../../lib/judge.ts)
- 근거 엔진: [../../lib/allergen-engine.ts](../../lib/allergen-engine.ts)
- 결과 UI: [../../components/AllergenEvidencePanel.tsx](../../components/AllergenEvidencePanel.tsx)
- 개인별 알레르겐 요약: [../../lib/personal-allergen-summary.ts](../../lib/personal-allergen-summary.ts)
- 연결 상태 API: [../../app/api/integrations/health/route.ts](../../app/api/integrations/health/route.ts)
- 테스트: [../../tests/allergen-engine.test.ts](../../tests/allergen-engine.test.ts)

## Verification

- 메뉴젠 중첩 XML 음식 2건과 해물파전 재료 7건 파싱: Passed by fixture unit test.
- 메뉴젠 주 근거가 해물파전 finding에 포함됨: Passed by fixture unit test.
- WHO/IUIS `Gal d 1` 상세가 난류 finding에 포함됨: Passed by fixture unit test.
- 식약처 19종 코드 완전성과 기존 안전 판정 회귀 테스트: Passed.
- TypeScript 검사와 전체 단위 테스트: Passed, 현재 51/51. 알레르기 미설정, 선택 항목 충돌, 비선택 성분 참고 분리, 난류·고등어·게·새우·조개류 상세 수량, 메뉴 카드 이유 우선순위 회귀 테스트를 포함한다.
- Next.js production build: Passed.
- Docker 이미지 재빌드와 컨테이너 healthcheck: Passed. `.env`와 API 메모가 최종 이미지에 포함되지 않음을 확인했다.
- 분석 API: Passed; 해물파전 5개 finding과 출처 역할, 매장 확인 불변값을 관찰했다.
- WHO/IUIS 공식 CSV: Passed live; 1,161건을 동기화했다.
- 사용자 제공 joint table 축약: Passed; 원본 1,638행에서 식약처 19종용 단백질 136개·아이소알레르겐 187개를 생성했다.
- 상세 API: Passed live; 땅콩 단백질 19개, 밀 단백질 28개, `Gal d 1.0101`과 연구 참고문헌을 반환했고 폐기된 `Ara h 4`는 제외했다.
- 고객 상세와 파트너 상태 UI: Passed by browser interaction; console warning/error 0건.
- 개인화된 근거 UI: Passed by browser interaction; 알레르기 0개 상태에서 `내 경고 0개`, 초록색 `현재 설정 기준 안심하고 고를 수 있는 후보`, 접힌 `원재료 알레르겐 참고 3개 · 내 알레르기 경고 아님`을 관찰했고 console warning/error는 0건이었다.
- 식품 전용 프로필 UI: Passed by browser interaction; 저장된 체리·오징어 선택을 복원한 상태에서도 `검사 결과지 상세` 문구와 전문 단백질 선택 버튼이 0개임을 확인했다. WHO/IUIS 데이터는 근거 API와 상세 패널에 계속 연결되며 console warning/error는 0건이었다.
- 모바일 완료 버튼 레이아웃: Passed by browser DOM/layout inspection; `position: static`, 공식 식품 영역 아래 321px 이후에 배치되어 겹침이 없고 console warning/error는 0건이었다.
- 모바일 분류 아코디언: Passed by browser interaction; 초기 카드 0개, 콩류 첫 클릭 5개 노출, 같은 탭 재클릭 시 0개로 접힘, `새우` 검색 시 공식 식품 1개 노출을 확인했고 console warning/error는 0건이었다.
- 주요 식품 세부 재료: Passed by browser interaction; 난류·유제품 11개와 꽃게·킹크랩·흰다리새우·새우젓·한치·굴·홍합·바지락·가리비·꼬막을 관찰했다. 치즈 선택·재클릭 취소와 부모 우유 분류 복원 테스트가 통과했고 console warning/error는 0건이었다.
- 저장 프로필 바로 판정: Passed by browser interaction; 저장된 `체리·오징어 / 채식` 프로필에서 목데이터 스캔 후 조건 화면 없이 6개 메뉴 결과로 이동했고, 결과 상단 칩이 같은 조건을 표시했다.
- 메뉴 제외 이유: Passed by unit test and browser interaction; 알레르기 재료는 `오징어 포함`, 식이 조건은 `채식 조건과 충돌`로 분리했고 실제 카드에서 `피하는 게 좋아요` 옆 한 줄 표시와 console warning/error 0건을 확인했다.
- 하단 메뉴 확인 재검증: Passed by browser interaction; 조건 수정 화면에서 `이전 / 6개 메뉴 확인하기`가 하단 내비게이션과 겹치지 않았고, 클릭 후 결과 화면으로 돌아왔으며 console warning/error는 0건이었다.
- 사용자 메뉴젠 실제 키 호출: Passed live; 상태 확인 1건, 실제 분석 20건, 메뉴젠 근거 59개를 관찰했다.
- 사용자 C002 실제 키 호출: Partial; configured/reachable는 true지만 제공기관이 `ERROR-503`을 반환해 healthy는 false다.

## Result

엔진의 활성 경로에서 NEIS가 제거되고, 메뉴젠이 음식·재료의 주 근거, C002가 보조, WHO/IUIS가 비점수형 단백질 상세로 분리됐다. 키 없이도 같은 계약을 fixture/snapshot으로 테스트할 수 있다. 고객 화면에서는 음식 성분의 존재 가능성이 더 이상 사용자의 개인 위험 경고로 오인되지 않으며, 일반 사용자는 식품명까지만 선택한다. 전문 단백질 데이터는 판정과 근거 안에 남고, 제외 메뉴는 목록에서 바로 짧은 이유를 확인할 수 있다.

## Failed Attempts and Changes

- 메모의 `/FdFood1` Base URL만 호출했을 때 `NO_OPENAPI_SERVICE_ERROR`를 확인했다. 처음에는 유사한 음식·재료·조리 통합 API로 잘못 연결해 `SERVICE_KEY_IS_NOT_REGISTERED_ERROR`가 발생했으나, 사용자가 지정한 “음식 및 재료 정보”의 기능 경로 `getKoreanFoodFdFoodList1`을 공식 페이지에서 확인해 바로잡고 회귀 테스트를 추가했다.
- 메뉴 20건 XML은 컨테이너 실측 84,447 bytes, 11.85초가 걸려 공통 8초 제한에서 중단됐다. 연결 확인은 1건만 요청하고 실제 메뉴젠 조회는 20초 제한을 사용하도록 분리했다.
- 최초 재귀 XML 수집기는 `<items><item>...</item></items>`의 `item` 배열 자체를 하나의 노드로 취급해 음식 0건을 반환했다. 일치 키가 배열이면 각 원소를 펼치도록 수정했고 테스트가 통과했다.
- WHO/IUIS CSV의 첫 공식 호출에서는 헤더와 행을 관찰했지만 후속 자동 호출은 사이트의 연결 검증 페이지를 반환했다. CSV 시작 헤더를 검증하고 hybrid snapshot 폴백을 추가했다.

## Remaining Risks

- 식약처 C002는 현재 키가 설정되고 서버까지 도달하지만 제공기관 `ERROR-503` 때문에 정상 데이터 행을 아직 받지 못했다.
- 메뉴젠 표준 재료와 매장 레시피 간 차이, 교차오염, 계절별 재료 변경은 자동으로 확정할 수 없다.
- WHO/IUIS prefix 매핑은 종과 식품 부위가 같은 난류/닭고기, 우유/쇠고기를 명시 목록으로 분리했지만 전문가 검토가 필요하다.
- 점수 임계값, 사용자 이해도, 알레르기 안전성은 실제 사용자·전문가 대상으로 Not measured.

## Retrospective

데이터가 더 상세하다는 사실과 음식 판정 근거가 더 강하다는 사실은 다르다. WHO/IUIS를 점수에서 분리한 것이 이번 변경의 핵심 안전 경계다.
