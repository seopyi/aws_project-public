# 카카오 장소 ID와 실제 메뉴 DB 연결

## Problem

사용자는 현재 위치, 개인 알레르기, 카카오 주변 식당, 자체 음식·알레르기 DB를 결합해 먹고 싶은 음식의 식당과 선택 가능한 메뉴를 추천하는 서비스를 요청했다. 핵심 위험은 카카오 검색 결과의 식당과 우리 DB의 실제 메뉴·알레르겐을 잘못 연결해, 다른 매장의 메뉴를 해당 식당 정보처럼 표시하는 것이다.

## Evidence

- 카카오 공식 Local API의 키워드 장소 검색 응답은 장소 `id`, 상호, 주소, 전화번호, 경도 `x`, 위도 `y`, 거리, 장소 URL을 제공한다.
- 같은 공식 응답 계약에는 음식점의 전체 메뉴, 실제 원재료, 알레르겐 정보가 없다.
- 카카오 지도 JavaScript API는 JavaScript 키와 등록 도메인이 필요하며 지도 중심 이동, 마커, 커스텀 오버레이를 지원한다.
- 사용자가 `카카오 식당 ID ↔ 실제 메뉴 ↔ 실제 알레르겐` 연결 신뢰도를 서비스의 핵심으로 정의했다.
- 사용자 메모에서 JavaScript 키 1개를 찾아 로컬 `.env`와 Docker 환경에 값 비노출 방식으로 반영했다. REST API 키 항목은 메모에 없다.
- `http://localhost:3000` Referer로 JavaScript 지도 SDK를 호출하면 현재 HTTP 401을 반환한다. 공식 가이드상 JavaScript SDK 도메인 등록과 카카오맵 사용 설정이 필요하다.
- Docker의 JavaScript 지도 설정 API는 configured=true를 반환하지만, live 장소 검색은 REST 키 부재로 HTTP 503을 반환한다.

## Goal

현재 위치 주변 식당을 찾되, 카카오 장소 정보와 우리 메뉴 DB의 증명 범위를 분리하고, 정확한 식당 ID가 연결된 메뉴만 보수적으로 평가한다.

## Requirements

- 자연어에서 먹고 싶은 음식과 식약처 19종 알레르기를 추출한다.
- 저장된 프로필 알레르기와 이번 검색 문장에서 감지한 알레르기를 합친다.
- 카카오 실검색은 현재 좌표, 음식점 카테고리, 반경, 거리순을 사용한다.
- 카카오 장소 `id`가 우리 DB의 `kakaoPlaceId`와 정확히 일치할 때만 메뉴를 조인한다.
- 이름·주소 유사성만으로 자동 연결하지 않는다.
- 알레르겐 충돌 메뉴는 제외, 전체 확인 완료·비충돌 메뉴는 `조건상 후보`, 일부 정보만 있는 메뉴는 `정보 부족`으로 표시한다.
- 식당 리스트 선택이 지도 중심·활성 마커·상세 카드와 동기화된다.
- 실제 키가 없는 live 모드는 목데이터로 조용히 대체하지 않는다.

## Alternatives

1. **카카오 식당명과 우리 매장명을 문자열 유사도로 연결**: 초기 연결률은 높지만 동명 매장과 지점 혼동 위험이 크다.
2. **카카오 장소 상세 페이지를 실시간 스크래핑해 메뉴 수집**: 최신 메뉴를 얻을 가능성이 있지만 제공 계약, 구조 변경, 원재료 부재 문제를 해결하지 못한다.
3. **카카오 place id 정확 일치 + 업주 검증 메뉴 DB**: 초기 데이터 확보 비용이 들지만 식당 정체성과 메뉴 출처를 감사할 수 있다.

## Decision

카카오 Local API는 위치·장소 발견 계층으로만 사용하고, 실제 메뉴·알레르겐은 별도 Restaurant Menu DB가 소유하도록 분리했다. 조인 키는 카카오 place id의 정확 일치만 허용한다. 메뉴 DB가 없으면 주소와 카카오 링크는 제공하지만 선택 가능한 메뉴 수를 계산하지 않는다.

메뉴 판정은 `candidate/avoid/unknown`으로 분리했다. `complete` 메뉴는 선택한 알레르겐과 충돌하지 않을 때만 후보가 되며, `partial` 메뉴는 알려진 충돌이 없더라도 정보 부족을 유지한다. 후보라는 표현도 무알레르기 보증으로 승격하지 않는다.

## Trade-offs

- 잘못된 자동 연결을 피하는 대신 신규 식당 대부분은 메뉴 미연결 상태로 시작한다.
- 카카오 검색 결과 수와 우리 DB 연결 식당 수는 크게 다를 수 있다.
- 자연어 규칙 기반 해석은 재현 가능하고 빠르지만 자유로운 표현을 모두 이해하지 못한다.
- JavaScript 지도 키는 브라우저에서 사용되므로 카카오 콘솔의 도메인 제한이 필요하다. REST 키는 서버에만 둔다.
- fixture 위치를 실제 현재 좌표 주변으로 이동해 지도 상호작용을 시연하지만, fixture 주소는 강남 데모 데이터이므로 실위치 정보로 사용하지 않는다.

## User Contribution

사용자가 현재 위치·내 알레르기·카카오 주변 식당·자체 DB의 결합식, 파스타와 우유·땅콩 사례, 순두부·돈까스·중식 추천 예시, 리스트 선택 후 지도 포커싱 UX, 그리고 식당·메뉴·알레르겐 연결 신뢰도가 핵심이라는 판단을 제공했다.

## AI Assistance

AI가 카카오 공식 API 계약을 조사하고, 요청 단위 mock/live 어댑터, place id 조인 모델, 자연어 의도 해석, 메뉴 판정과 정렬, 모바일 리스트·지도·상세 UI, 테스트와 문서를 구현했다.

## Implementation

- 카카오 서버 검색: [../../lib/integrations/kakao-local.ts](../../lib/integrations/kakao-local.ts)
- 식당·메뉴 데모 DB: [../../data/restaurant-menu-db.ts](../../data/restaurant-menu-db.ts)
- 의도 해석과 추천 판정: [../../lib/restaurant-recommendation.ts](../../lib/restaurant-recommendation.ts)
- 추천 API: [../../app/api/restaurants/recommend/route.ts](../../app/api/restaurants/recommend/route.ts)
- 모바일 추천·지도 UI: [../../components/NearbyRestaurantExplorer.tsx](../../components/NearbyRestaurantExplorer.tsx)
- 회귀 테스트: [../../tests/restaurant-recommendation.test.ts](../../tests/restaurant-recommendation.test.ts)
- 운영 경계 문서: [../restaurant-recommendations.md](../restaurant-recommendations.md)

## Verification

- TypeScript 검사: Passed (`npm run typecheck`, 2026-08-19)
- 자동 테스트: Passed (42/42, `npm test`, 2026-08-19)
- 자연어 `우유 + 땅콩 + 파스타` 분리: Passed
- 파스타 데모 A식당 5개 중 후보 2개·제외 3개: Passed
- 동일 상호라도 다른 카카오 ID는 메뉴 미연결 처리: Passed
- 새우 조건 순두부 후보 6개·제외 2개, 돈까스 후보 5개·제외 0개: Passed
- Next.js 프로덕션 빌드: Passed (`npm run build`, 2026-08-19)
- Docker 이미지 재빌드와 컨테이너 헬스체크: Passed (`aws_project-eatsafe-1`, `healthy`, 2026-08-19)
- Docker fixture 추천 API: Passed (`파스타`, `milk+peanut`, 장소 3개, 첫 식당 후보 2개·제외 3개)
- JavaScript 지도 키 로컬 적용: Passed; `.env`와 Docker 설정 API에서 configured=true, 키 길이 32를 값 비노출 방식으로 확인했다.
- JavaScript 지도 SDK 실제 호출: Blocked by Kakao configuration; `http://localhost:3000` Referer에서 HTTP 401.
- REST 장소 검색: Blocked by missing credential; HTTP 503와 `KAKAO_REST_API_KEY가 설정되지 않았습니다`, fixture 폴백 없음.
- 앱 첫 화면의 `주변 추천` 탭 렌더링: Passed (HTTP 200 응답 검사)
- 실제 카카오 정상 응답: Pending; JavaScript SDK 도메인·지도 사용 설정과 REST API 키가 추가되면 재검증한다.
- 실제 운영 식당 메뉴의 정확성·갱신률: Not measured

## Result

하단 `주변 추천`에서 현재 위치, 프로필 또는 자연어 알레르기, 음식 의도를 결합해 식당 목록을 만들고, 식당 선택과 지도·상세 메뉴를 동기화하는 데모가 구현됐다. 카카오 장소만 있고 실제 메뉴가 없는 경우에는 추천 결과를 만들지 않는 신뢰 경계가 코드와 UI에 반영됐다.

## Failed Attempts and Changes

- 첫 자연어 알레르기 추출은 `땅콩` 안의 한 글자 별칭 `콩`을 대두로도 인식했다. 별칭을 긴 항목부터 적용하고 긴 별칭에 포함된 짧은 별칭을 가리는 방식으로 바꿔 `땅콩 → peanut`만 남겼다.
- 처음 식당 위험 상태를 후보 유무만으로 정하려 했지만 새우 메뉴가 다수인 중식당도 후보 1개 때문에 일반 추천으로 보였다. 제외 메뉴가 3개 이상이며 후보보다 많으면 식당을 `주의 필요`로 분리했다.

## Remaining Risks

- JavaScript 키는 적용됐지만 카카오 콘솔의 JavaScript SDK 도메인 `http://localhost:3000` 또는 카카오맵 사용 설정이 빠져 있어 현재 SDK가 401을 반환한다.
- REST API 키가 메모에 없어 실제 주변 식당 검색은 아직 시작할 수 없다.
- 실제 메뉴 DB를 확보하려면 업주 등록, 메뉴판 VLM 초안, 원재료 확인, 검증일 만료와 변경 이력이 필요하다.
- 카카오 place id가 폐점·이전·지점 변경으로 달라질 때 재연결 절차가 필요하다.
- 교차오염과 당일 재료 변경은 정적 메뉴 DB만으로 보증할 수 없다.
- 자연어 의도 해석은 규칙 기반 MVP이며 다국어와 오탈자 평가가 필요하다.

## Retrospective

주변 검색 자체보다 장소 정체성과 메뉴 증거를 같은 매장으로 연결하는 과정이 더 중요한 문제였다. 데이터가 없는 식당을 숨기거나 추정으로 채우지 않고 `정보 부족`으로 노출하는 것이 추천 수를 늘리는 것보다 안전성과 데이터 수집 우선순위를 분명하게 만들었다.
