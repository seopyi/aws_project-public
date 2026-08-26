# 먹어도돼 · EatSafe Korea

외국인 관광객이 낯선 한식의 맛·식감·비슷한 음식·한국식 먹는 법을 이해하고, 알레르기·종교·채식 조건을 직원에게 정확히 확인하도록 돕는 모바일 웹 PoC입니다. 사진 AI는 메뉴명·가격·매장 단서만 읽고, 재료·알레르기는 정확히 연결된 실제 자료가 있을 때만 판정합니다. 연결되지 않으면 `성분 미확인`으로 유지합니다.

## 바로 실행

```bash
docker compose up --build
```

- 손님 화면: <http://localhost:3000>
- 사장님 포털: <http://localhost:3000/partner>
- 상태 확인: <http://localhost:3000/api/health>

Docker 없이 개발할 때는 Node.js 22에서 다음을 실행합니다.

```bash
npm install
npm run db:setup
npm run dev
```

이 경우 `.env`의 `DATABASE_URL`이 실행 중인 PostgreSQL을 가리켜야 합니다. 로컬 DB만 Docker로 띄우려면 `docker compose up -d postgres`를 사용하며 기본 호스트 포트는 기존 PostgreSQL과 충돌을 피한 `54329`입니다.

## 1분 데모

1. 손님 화면에서 실제 메뉴판 사진을 선택하고 Bedrock 메뉴 스캔을 실행합니다.
2. `English`와 `채식`을 선택하고 결과를 확인합니다.
3. 비빔밥을 열어 맛·식감·비슷한 음식·한국식 먹는 순서와 데이터 출처를 확인합니다.
4. `직원에게 이 메뉴 확인하기`를 눌러 큰 한글 질문과 영문 번역 카드를 보여줍니다.
5. 된장찌개의 `매장 확인 요청`을 누르고 별도 탭의 사장님 포털에서 `아니오`라고 답합니다.
6. 최대 3초 뒤 된장찌개가 최신 매장 확인 상태로 다시 판정되는 것을 확인합니다.

AI가 읽은 메뉴는 실제 매장 성분 자료가 정확히 연결되기 전까지 `성분 미확인`으로 유지됩니다.

## 실제 식품 기준 알레르기 선택

`내 조건`에서는 WHO/IUIS 코드가 아니라 실제 식품을 먼저 고릅니다.

- `견과·씨앗`: 잣, 땅콩, 아몬드, 호두, 캐슈넛, 피스타치오, 피칸, 헤이즐넛 등
- `콩류`: 대두, 완두, 렌틸, 병아리콩, 녹두 등
- `곡류`: 밀, 듀럼밀, 메밀, 쓴메밀, 보리, 호밀 등
- `과일·채소`: 복숭아, 토마토, 사과, 키위, 망고 등
- 검사결과에 표준명이 있을 때만 선택 식품 안에서 `Pin k 2` 같은 WHO/IUIS 단백질·세부 변이를 추가합니다.

사용자 제공 joint table 1,638행과 식약처 부모 분류에 연결한 실제 재료 목록에서 현재 사용자용 섭취 식품·재료 81종, 단백질 219개, 아이소알레르겐 314개를 생성했습니다. 잣은 식약처 공식 19종 판정과 연결되고, 아몬드·캐슈처럼 19종 밖의 식품은 별도 ID로 유지됩니다. 난류·유제품·수산물·육류도 달걀·치즈·흰다리새우·굴처럼 실제 재료 단위로 선택하되 식약처 부모 분류 보호를 유지합니다. 확장 식품의 실제 메뉴 데이터가 없으면 후보로 단정하지 않고 `정보 부족/확인 필요`를 유지합니다. 선택은 다른 프로필 조건과 함께 이 브라우저에만 저장되고, 사용자가 고른 여행 기간(기본 7일, 1~30일)이 지나면 만료됩니다.

원본 CSV를 갱신한 뒤 카탈로그를 다시 만들려면 다음을 실행합니다.

```bash
npm run data:food-sources -- "C:\\path\\to\\jointtable.csv"
```

## 공식 다국어 K-food 카탈로그

한식진흥원 공식 외국어표기 800개와 농림수산식품교육문화정보원 정제 레시피 537행·연결 재료 5,933행을 PostgreSQL 기준 데이터로 적재합니다. 지원 언어는 한국어, 영어, 일본어, 중국어 간체, 중국어 번체입니다.

```text
GET /api/kfood/catalog?query=육회&locale=ja
GET /api/kfood/catalog?kind=recipe&locale=en&status=review-needed&limit=20
```

공식 메뉴명과 정확히 일치한 레시피 144행만 공식 번역을 상속합니다. 나머지는 AI나 유사도 매칭으로 채우지 않고 한국어 원문과 `review-needed`를 반환합니다. 재료 목록도 현재 한국어 원문이므로, 이 데이터는 한식 이해·검색용 기준 데이터이지 특정 식당의 최신 레시피나 알레르기 안전 보증이 아닙니다.

메뉴젠 3,250개 음식은 한식진흥원 800선의 정확 일치 번역을 가장 먼저 사용하고, 그다음 서울관광재단 다국어 메뉴 설명 약 87만 행에서 한국어 메뉴명이 정확히 일치한 번역을 사용합니다. 같은 음식에 여러 번역이 있으면 최빈값과 출처 합의율을 저장하고, 낮은 합의·미번역 한글·숫자뿐인 이름·고유 음식명 불일치는 `review-needed`로 분리합니다. 메뉴젠 재료 1,388개 고유명은 원본에 포함된 영어명을 함께 적재합니다.

```bash
npm run db:migrate
npm run db:sync:translations -- "C:\\path\\to\\서울관광재단_다국어메뉴설명정보_20230111"
```

식당별 메뉴 관계까지 포함한 전체 87만 행을 적재하려면 같은 폴더를 다음 명령에 전달합니다. 5개 언어 파일은 메뉴 ID·식당 ID를 행마다 대조한 뒤 하나의 메뉴 행으로 합쳐지고, 식당 약 3.2만 개는 별도 테이블로 정규화됩니다.

```bash
npm run db:migrate
npm run db:import:seoul-menus -- --source-dir "C:\\path\\to\\서울관광재단_다국어메뉴설명정보_20230111"
```

전체 데이터는 `seoul_tourism_restaurants`, `seoul_tourism_menus`에 저장됩니다. `seoul_tourism_menu_dish_links`는 한국어 메뉴명이 메뉴젠 음식명과 정확히 일치한 경우만 일반 음식 참고 근거로 연결하며, 이를 특정 식당의 실제 재료나 알레르기 안전 확인으로 사용하지 않습니다. 원본 파일별 SHA-256, 언어별 행 수, 누락 통계와 적재 결과는 `seoul_tourism_dataset_imports`에 남습니다.

```text
GET /api/kfood/references?query=육회&locale=en
GET /api/kfood/references?query=비빔밥&locale=ja
```

일본어·중국어 재료 번역이 없으면 검증되지 않은 값을 생성하지 않고 영어 또는 한국어 폴백과 출처 상태를 응답합니다. C002 제품·원재료 원문은 번역으로 의미를 바꾸지 않고 한국어 근거로 보존하며, 원문과 분리한 고정 알레르겐 ID를 사용해 번역이 안전 판정을 바꾸지 않도록 합니다.

### DB 데이터 보기

Supabase를 연결했다면 Dashboard의 Table Editor에서 `official_menus`, `menu_translations`, `recipes`, `recipe_ingredients`, `menugen_dish_translations`, `ingredient_translations`를 보는 방법이 가장 간단합니다. 로컬 Compose에는 [Adminer DB 화면](http://localhost:18080)도 포함됩니다. 시스템 `PostgreSQL`, 서버 `postgres`, 사용자/암호/DB `eatsafe`로 접속하면 됩니다. DBeaver·pgAdmin을 쓸 때는 `.env.example`의 호스트 연결 정보를 사용합니다. 현재 적재 상태는 `npm run db:status`, 스키마와 실제 DB 왕복 검증은 `npm run db:test`로 확인합니다.

Supabase로 공유할 때는 서버용 PostgreSQL connection string을 `DATABASE_URL`에 넣고 `DATABASE_SSL=require`로 실행한 뒤 `npm run db:setup`을 한 번 수행합니다. Supabase API 키, Auth, Realtime, 전용 SDK에는 의존하지 않으므로 이후 AWS RDS에서도 동일 SQL과 저장소 코드를 사용합니다.

### 메뉴젠·C002 DB snapshot 갱신

메뉴젠과 식약처 C002는 앱 요청 경로에서 매번 호출하지 않고 PostgreSQL snapshot을 먼저 조회합니다. 전체 원본 동기화와 기존 레시피 재료의 알레르기 근거 매핑은 다음 한 명령으로 수행합니다.

```bash
npm run db:setup:all
```

개별 소스와 매핑만 다시 실행할 수도 있습니다.

```bash
npm run db:sync:menugen
npm run db:sync:c002 -- --resume
npm run db:map:allergens
docker compose --profile data-sync run --rm reference-sync
```

각 실행은 `reference_sync_runs`에 성공·실패·원본 총건수·수신/적재 건수를 기록합니다. 메뉴젠은 음식과 재료 원본을 보존하고, C002는 100만 건 이상의 제조보고 원재료를 전부 순회하되 판정에 쓰는 제품×알레르겐 대표 보조 사례로 축약합니다. 실패한 전체 동기화는 `--resume`으로 완료 페이지 다음부터 재개합니다. 식품안전나라가 제한 운영 메시지를 반환하는 시간에는 C002 동기화가 실패 기록을 남기고 종료되므로 제한 시간 밖에서 재개합니다.

원본 파일을 갱신한 뒤 카탈로그를 재생성할 때는 다음 세 경로를 넘깁니다.

```bash
npm run data:kfood -- "C:\\path\\to\\레시피_기본정보_전체_정제.csv" "C:\\path\\to\\레시피_재료정보_전체_정제.csv" "C:\\path\\to\\한식메뉴_외국어표기_800선.xlsx"
```

## 주변 식당 추천 데모

하단의 `주변 추천`에서 “우유랑 땅콩 알레르기 있는데 파스타 먹고 싶어”처럼 검색할 수 있습니다.

- 자연어에서 음식과 식약처 19종 알레르기를 분리하고 저장된 내 조건과 합칩니다.
- 카카오 장소의 거리·주소·전화·좌표를 사용합니다.
- 카카오 식당 ID가 우리 메뉴 DB와 정확히 일치할 때만 메뉴별 후보·제외 수를 계산합니다.
- 식당을 누르면 지도 중심, 활성 마커, 식당 상세와 실제 메뉴 목록이 함께 바뀝니다.
- 실제 메뉴가 연결되지 않은 카카오 식당은 `정보 부족`으로 표시하며 안전 후보를 만들지 않습니다.
- 실제 카카오 상호가 출처가 있는 프랜차이즈와 일치하면 브랜드 공개 알레르기표를 참고 연결합니다. 이 경우 알려진 충돌은 표시하지만 지점 판매 여부가 확인되지 않았으므로 비충돌 후보 수는 만들지 않습니다.
- 카테고리 일반 정보는 회색, 확인 필요는 주황, 충돌 가능성이 높은 경우는 빨강으로 표시합니다. 초록 후보는 매장 확인 또는 촬영 메뉴에 연결된 공식 공개표 근거가 있을 때만 사용합니다.

현재는 목데이터로 전체 흐름을 확인할 수 있습니다. 카카오 키 설정과 실제 메뉴 확보 전략은 [docs/restaurant-recommendations.md](docs/restaurant-recommendations.md)를 참고하세요.

## 데이터 근거 수준과 메뉴 변경 이력

메뉴 판정과 주변 식당 탐색은 같은 7단계 근거 정책을 사용합니다: `매장 확인`, `브랜드 공식 공개표`, `출처 미검증 브랜드 참고`, `공공 메뉴명`, `성분 미확인(일반 음식 참고)`, `카테고리만`, `근거 없음`. 각 수준은 충돌 비교·비충돌 후보·지점 판매 주장 가능 여부가 다르며, 화면에 근거와 한계를 함께 표시합니다. 일반 음식 지식은 설명·문화 가이드에만 사용하고 재료·알레르기 충돌 비교에는 사용하지 않습니다.

프랜차이즈 공개표 동기화는 원천과 메뉴별 SHA-256 digest를 저장하고 `신규/변경/유지/종료`를 PostgreSQL에 기록합니다. 동일한 원천 버전을 다시 실행하면 변경 이력을 중복 생성하지 않습니다.

```bash
npm run db:migrate
npm run db:sync:franchise
```

현재 카탈로그는 5개 브랜드 369개 메뉴입니다. 기존 4개 브랜드 272개는 원본에 기록된 출처 등급을 유지하고, 설빙 97개는 사용자가 공식자료로 확인한 제공 워크북으로 연결합니다. 공개 원본 URL·게시일이 파일에 없으므로 `공식 제공파일`이라는 출처와 현재 지점 판매 여부·레시피 최신성·교차접촉 미확인을 함께 표시합니다.

서울관광재단 식당 32,250개 중 상호·자치구 또는 상호·지점·자치구 조합이 데이터 내부에서 유일한 30,623개만 카카오 장소 자동 연결 대상으로 사용합니다. 충돌 1,627개는 삭제하지 않고 자동 연결과 관광 메뉴 후보에서 제외하며, 실제 카카오 검색에서 상호·지점·자치구가 일치한 장소 ID만 영구 저장합니다. 카카오 주소와 자치구가 다른 동명 식당도 후보로 표시하지 않습니다.

## 실제 메뉴판 OCR 평가

실제 사진과 사람이 작성한 정답 manifest를 준비하면 메뉴명 precision·recall·F1, 문서 완전 일치율, 가격·매장 단서 정확도, 평균·p50·p95 지연 시간을 측정할 수 있습니다.

```bash
npm run eval:ocr -- evaluation/ocr-manifest.json
```

형식은 [ocr-manifest.example.json](evaluation/ocr-manifest.example.json)을 참고합니다. 사진을 평가하기 전에는 정확도 수치를 주장하지 않습니다.

## Bedrock 실연동 메뉴판 스캔

고객 스캔 화면은 실제 메뉴판 사진과 Bedrock만 사용합니다. 목데이터/실사용 전환 UI와 사용자 요청의 fixture 경로는 제거했습니다.

- 실제 사진을 Bedrock에 보내 메뉴명·가격·사진에 보이는 매장 단서만 읽습니다.
- 정확한 매장·브랜드 성분 자료가 연결된 메뉴에서만 메뉴젠·C002·WHO/IUIS 보조 분석을 요청하며, 연결되지 않은 메뉴는 `성분 미확인`으로 표시합니다.
- fixture 입력은 외부 API 장애와 코드 회귀를 재현하는 자동 테스트 내부에만 남아 있으며 고객 화면이나 `/api/scan`에서는 선택할 수 없습니다.

스캔 메뉴는 `현재 촬영한 메뉴판 · AI 구조화`로 표시합니다. 기본 재료 목록은 비어 있으며, 정확히 연결된 매장·브랜드 자료가 있을 때만 성분을 채웁니다. 메뉴 정보의 출처·기준일과 현재 레시피의 매장 확인 여부는 서로 다른 필드로 보존합니다.

실제 메뉴판 분석과 음성을 연결하려면 `.env.example`을 참고해 실행 환경을 설정하고 컨테이너에 AWS 자격 증명을 공급합니다.

```env
SPEECH_MODE=polly
AWS_REGION=ap-northeast-2
BEDROCK_MODEL_ID=global.amazon.nova-2-lite-v1:0
```

Bedrock으로 처음 추출한 메뉴는 의도적으로 모두 `확인 필요`입니다. Polly가 비활성화되거나 호출에 실패하면 브라우저 Web Speech API가 음성을 담당합니다. AWS IAM 권한과 모델 액세스는 별도로 준비해야 합니다.

## 메뉴젠 + C002 + WHO/IUIS 알레르겐 근거

메뉴 상세를 열면 다음 근거를 병렬로 결합합니다.

```text
VLM 추정 음식명·재료
  ├─ 농진청 메뉴젠 XML 음식·재료·알레르기 정보 (주 근거)
  ├─ 자체 Ingredient DB (간장→대두/밀 등)
  ├─ 식약처 C002 가공제품 원재료 사례 (보조)
  └─ 식약처 공식 19종 taxonomy로 판정
          ↓
     가능성 높음 / 가능성 있음 + 근거 목록
          ├─ WHO/IUIS 공식 단백질·아이소알레르겐·연구 근거 상세 (점수 미반영)
          ↓
     실제 식당 레시피 확인 필요
```

키는 채팅이나 소스에 붙이지 말고 프로젝트 루트의 `.env`에만 저장합니다.

현재 프로젝트의 `*api*.txt` 메모에서 서버용 키만 `.env`로 옮기려면 다음을 실행할 수 있습니다. NEIS 키는 현재 구조에서 사용하지 않으며 가져오지 않습니다. `.env`와 API 메모는 Git 및 Docker 빌드 컨텍스트에서 제외됩니다.

```powershell
.\scripts\configure-local-api-keys.ps1
```

```env
RDA_MENUGEN_ENDPOINT=https://apis.data.go.kr/1390803/AgriFood/FdFood1/getKoreanFoodFdFoodList1
RDA_MENUGEN_API_KEY=발급받은_농진청_공공데이터_키
MFDS_API_KEY=발급받은_식약처_키
ALLERGEN_DATA_MODE=hybrid
WHO_IUIS_MODE=hybrid
KAKAO_REST_API_KEY=발급받은_카카오_REST_API_키
KAKAO_JAVASCRIPT_KEY=발급받은_카카오_JavaScript_키
```

저장 후 `docker compose up --build -d`를 다시 실행하고 다음 주소에서 실제 연결 상태를 확인합니다.

- <http://localhost:3000/api/integrations/health>
- 사장님 포털의 `알레르겐 데이터 소스 → 연결 확인`

`rda-menugen`과 `mfds-c002` 모두 `healthy: true`, `mode: "live"`가 나와야 두 키와 응답 구조 검증이 완료된 것입니다. 고객 메뉴판 스캔은 키가 없거나 Bedrock 호출이 실패해도 fixture로 폴백하지 않습니다. 환경변수 `hybrid`는 모드가 없는 기존 서버 호출에만 호환용으로 남아 있습니다. WHO/IUIS는 키 없이 공식 base allergen CSV를 동기화하고, 업로드한 joint table에서 식약처 19종용 136개 단백질·187개 아이소알레르겐과 식품 우선 선택용 81종·219개 단백질·314개 아이소알레르겐을 각각 생성해 사용합니다. 자세한 계약과 한계는 [docs/integrations.md](docs/integrations.md)를 참고하세요.

## 검증

```bash
npm run check
npm run build
docker compose up --build -d
```

## AWS 원클릭 배포와 CI/CD

현재 MVP는 AWS CDK로 **CloudFront → 단일 EC2(t3.small) → Nginx → Next.js Docker**에 배포되며, PostgreSQL 16도 같은 EC2의 별도 Docker 볼륨에서 실행됩니다. DB 계정과 외부 API 키는 Secrets Manager가 보관하고, 컨테이너 시작 시 migration과 seed를 멱등 적용합니다. PostgreSQL은 매일 S3에 dump하며 14일 보존합니다. SSH와 DB 포트는 열지 않고 SSM으로 배포·운영하며, CloudFront 비밀 헤더가 없는 EC2 직접 요청은 403으로 차단합니다.

AWS CLI 로그인과 Docker가 준비된 PC에서 최초 한 번 실행합니다.

```powershell
.\scripts\deploy-aws-mvp.ps1 -Profile 내_AWS_프로필 -SyncSecrets -ConfigureGitHubVariables
```

이후 `main` 푸시는 GitHub Actions가 앱 테스트·빌드, CDK 테스트·합성, Docker 빌드를 모두 통과한 경우에만 `EatSafeMvpStack`을 갱신하고 배포 URL의 `/api/health`까지 검사합니다. ALB·Fargate·RDS는 초기 트래픽에서 고정비가 커 현재 배포에서 제거했고, CPU·가용성·DB 병목이 측정되면 확장 목표 구조로 다시 도입합니다. 자세한 리소스와 운영·비용 한계는 [infra/README.md](infra/README.md)를 참고하세요.

요구사항은 [docs/requirements.md](docs/requirements.md), 발표 순서·기능별 기술 선택·예상 질문 답변은 [docs/presentation-demo-guide.md](docs/presentation-demo-guide.md), ERD·시스템 설계는 [docs/presentation-architecture.md](docs/presentation-architecture.md), API는 [docs/api.md](docs/api.md), 기술 선택 근거는 [docs/decision_log](docs/decision_log)에서 확인할 수 있습니다.

## 운영 전 보강 항목

- URL 접근 방식 → 권한이 필요한 운영 인증
- 기본 데모 메뉴 → 검증된 매장 데이터
- 단일 EC2/S3 백업의 복구 훈련과 실제 트래픽 기반 ECS·RDS 전환 기준 확정
- 브라우저 음성 → Polly 캐시 및 접근성 당사자 테스트
- 3초 폴링 → 운영 트래픽에 맞춘 이벤트/메시징 구조
- 메뉴젠·WHO/IUIS 조회 캐시 → 주기적 동기화 작업과 버전 고정 snapshot

이 서비스는 의료 조언이나 무알레르기 보증을 제공하지 않습니다. 심각한 알레르기가 있다면 주문 전 직원에게 직접 확인해야 합니다.
