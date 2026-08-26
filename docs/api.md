# API 계약

| Method | Path | 용도 |
|---|---|---|
| `POST` | `/api/scan` | multipart 메뉴판 `image` 필수. 항상 Bedrock live로 메뉴명·가격·사진에 보이는 매장 단서만 추출하고 음식 설명 DB를 재사용하며 `observationId`를 반환. 정확한 성분 자료 연결 전 `ingredients`는 비어 있음 |
| `POST` | `/api/scan-observations/{observationId}/place-candidate` | 동의받은 현재 좌표로 150m 안 카카오 음식점을 조회하고 사진 속 상호·전화번호·주소, 메뉴 조합 추론 업종, 카카오 업종, 거리를 점수화해 1순위 후보만 기록. 좌표는 저장하지 않음 |
| `PATCH` | `/api/scan-observations/{observationId}/place` | 후보를 `confirm` 또는 `dismiss`. 한 번 처리한 촬영에는 다시 질문하지 않음 |
| `GET` | `/api/menu/{storeId}` | 매장 메뉴와 최신 검증 상태 조회 |
| `POST` | `/api/judge` | 메뉴 배열과 프로필을 `safe/ask/avoid`로 판정하고 데이터 근거 수준·허용 범위를 함께 반환 |
| `POST` | `/api/allergens/analyze` | `dataMode=fixture|live`를 포함해 정확히 연결된 메뉴 재료를 메뉴젠(주)·C002(보조)·Ingredient DB·공식 19종으로 보조 분석하고 WHO/IUIS 상세를 추가. `canCompareKnownConflicts=false`인 메뉴에서는 호출하지 않음 |
| `GET` | `/api/allergens/iuis` | 분석 결과의 내부 근거 확인용 WHO/IUIS 카탈로그 조회(사용자 프로필에는 저장하지 않음) |
| `GET` | `/api/integrations/health` | 메뉴젠·C002 키의 실응답과 WHO/IUIS 동기화 상태 검사; 키 값은 반환하지 않음 |
| `POST` | `/api/restaurants/recommend` | JSON 본문의 `query`, `latitude`, `longitude`, `allergies`, `foodAllergens`, `mode`로 장소를 검색한다. 카카오 장소 ID와 관광 식당·프랜차이즈 브랜드의 기존 영구 링크를 재사용한다. 관광 식당은 상호+지점+자치구가 유일하거나, 지점이 없을 때 상호+자치구가 데이터셋에서 유일한 경우만 새 링크를 저장한다. 위치·알레르기는 브라우저 URL에 넣지 않음 |
| `GET` | `/api/kfood/catalog` | 공식 한식 800선 또는 정제 레시피 카탈로그를 `ko/en/ja/zh-CN/zh-TW`로 검색. `kind`, `locale`, `query`, `status`, `limit` 지원 |
| `GET` | `/api/kakao/config` | 지도 표시용 도메인 제한 JavaScript 키의 설정 여부와 SDK 로드 값을 반환 |
| `GET` | `/api/places/{placeId}/reports` | 해당 카카오 장소의 최근 30일 여행자 현장 답변을 질문별 개수·최근 기록·일치/엇갈림 상태로 조회 |
| `POST` | `/api/places/{placeId}/reports` | 직원에게 직접 들었다는 확인과 질문·답변을 저장. 같은 브라우저 토큰의 동일 질문은 새 행 대신 최신 기록으로 갱신 |
| `GET/POST` | `/api/questions` | 매장 질문 목록 조회/고객 질문 생성 |
| `GET` | `/api/questions/{questionId}` | 3초 폴링용 질문 상태 조회 |
| `POST` | `/api/questions/{questionId}/answer` | 사장님 예/아니오 답변 저장 및 메뉴 검증 반영 |
| `POST` | `/api/menu/{storeId}/{menuId}/verify` | 메뉴 전체 검증 처리 |
| `GET` | `/api/speech` | Polly MP3 또는 브라우저 음성 폴백 모드 반환 |
| `GET` | `/api/stores/{storeId}/qr` | 손님 URL QR SVG 생성 |
| `POST` | `/api/demo/reset` | 데모 데이터 초기화 |
| `GET` | `/api/health` | PostgreSQL 연결과 공식 메뉴·번역·레시피·재료 count를 포함한 컨테이너 헬스체크. DB 장애 시 503 |

런타임 상태는 PostgreSQL에 저장한다. 현장 답변의 브라우저 토큰은 원문 대신 SHA-256 해시만 저장한다. 촬영 관찰에는 구조화한 메뉴, 사진에서 실제로 읽힌 상호·전화번호·주소 단서, 사용자가 확인한 카카오 장소를 저장하며 원본 사진과 현재 좌표는 저장하지 않는다.

`/api/restaurants/recommend`의 `evidence.level`은 `restaurant-verified`, `official-brand`, `brand-reference-unverified`, `public-menu-only`, `generic-dish-reference`, `category-only`, `unknown` 중 하나다. 장소 동일성은 `placeIdentity`, 메뉴 데이터의 범위는 `menuDataScope`로 별도 반환한다.

- `seoul-tourism-exact`: 카카오 상호·자치구와 공공데이터 식당 조합이 유일하게 일치하고 영구 링크가 저장된 상태다. 지점이 있으면 지점명까지 완전 일치해야 한다. 장소만 정확하며 공공 메뉴는 역사적 참고 자료이므로 `candidateMenuCount=0`을 유지한다.
- `franchise-branch-exact`: 카카오 음식점 상호의 브랜드 별칭이 정확히 일치하고 영구 링크가 저장된 상태다. 브랜드 공개표는 해당 지점의 현재 판매 메뉴를 확인한 것이 아니므로 비충돌 후보를 만들지 않는다.
- `seoul-tourism-suggested/ambiguous`와 `official-brand-reference`: 영구 정확 링크가 아닌 후보/상호 기반 참고 상태다.
- `kakao-place-id`: 자체 메뉴 DB가 카카오 장소 ID로 직접 연결된 가장 강한 기존 경로다.

확정 링크는 `place_data_links`에 판정 방법(`name-branch-district-exact`, `name-district-unique`, `brand-alias-exact`, `manual`), 신호, 카카오 장소 스냅샷, 소스 버전, 최초·마지막 관측 시각과 함께 저장한다. 같은 카카오 장소·대상 유형의 다른 대상을 자동으로 덮어쓰지 않는다.

`brandDisclosure.sourceType`은 `official-url`, `official-capture`, `official-provided-workbook`, `user-provided-image`, `user-provided-workbook` 중 하나다. 설빙 제공 워크북은 사용자가 공식자료로 확인했으므로 메뉴 97개와 `evidence.level=official-brand`를 반환한다. 다만 제공 파일에 공개 원본 URL·게시일이 없고 현재 지점 판매 여부가 확인되지 않아 주변 추천의 `candidateMenuCount=0`은 유지한다.

`/api/kfood/catalog`는 생성 JSON을 직접 검색하지 않고 PostgreSQL의 정규화 테이블을 조회한다. DB 연결이나 seed가 없으면 JSON으로 폴백하지 않고 `DATABASE_NOT_CONFIGURED` 또는 `DATABASE_UNAVAILABLE` 503을 반환한다.

고객 `/api/scan`은 live 전용이며 `mode=fixture`를 실행 경로로 사용하지 않는다. 알레르겐 외부 소스의 내부 검사에서는 `fixture|live`를 구분하며, `live` 호출이 실패하면 fixture로 대체하지 않고 각 소스의 `healthy: false`와 오류 메시지를 반환한다.

## K-food 카탈로그

`GET /api/kfood/catalog`는 두 종류의 읽기 전용 기준 데이터를 제공한다.

- `kind=official`: 한식진흥원 800선의 공식 메뉴명과 설명. 모든 지원 로케일은 `localizationStatus=official`이다.
- `kind=recipe`: 농림수산식품교육문화정보원 정제 레시피와 재료. 한식진흥원 한국어 메뉴명과 공백·문장부호를 제외하고 정확히 일치한 레시피만 공식 외국어 표기를 연결한다.

예: `/api/kfood/catalog?kind=recipe&query=육회&locale=ja&status=official&limit=10`

`locale`은 `ko`, `en`, `ja`, `zh-CN`, `zh-TW`를 지원하며 `zh`, `zh-Hans`, `zh-Hant`, `zh-HK` 별칭도 정규화한다. 외국어 공식 표기와 정확히 연결되지 않은 레시피는 번역을 생성하지 않고 한국어 원문, `fallbackLocale=ko`, `localizationStatus=review-needed`를 반환한다. 레시피 재료명은 현재 `ingredientLocale=ko`다. 이 카탈로그는 일반 조리법 참고 데이터이며 특정 식당의 최신 레시피나 알레르기 안전 검증으로 사용하지 않는다.
