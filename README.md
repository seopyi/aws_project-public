# 먹어도돼 · EatSafe Korea

메뉴판을 개인의 알레르기·종교·채식 조건에 맞춰 `먹을 수 있어요 / 확인 필요 / 피하는 게 좋아요`로 재구성하는 모바일 웹 MVP입니다. AI 추정은 안전 판정으로 승격하지 않고, 사장님 답변이 쌓이는 검증 루프를 핵심으로 구현했습니다.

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
npm run dev
```

## 1분 데모

1. 손님 화면에서 `목데이터 데모`를 선택하고 셔터를 누릅니다.
2. `채식`을 선택하고 결과를 확인합니다.
3. `된장찌개`의 `사장님께 바로 물어보기`를 누릅니다.
4. 별도 탭의 사장님 포털에서 질문에 `아니오`라고 답합니다.
5. 최대 3초 뒤 손님 화면에서 된장찌개가 매장 검증 완료 상태로 다시 판정됩니다.
6. `메뉴 전체 듣기`로 브라우저 음성 안내를 확인합니다.

`해물파전 + 갑각류`, `김치찌개 + 할랄` 조합은 명시적 충돌로 즉시 `피하는 게 좋아요`가 됩니다.

## 실제 식품 기준 알레르기 선택

`내 조건`에서는 WHO/IUIS 코드가 아니라 실제 식품을 먼저 고릅니다.

- `견과·씨앗`: 잣, 땅콩, 아몬드, 호두, 캐슈넛, 피스타치오, 피칸, 헤이즐넛 등
- `콩류`: 대두, 완두, 렌틸, 병아리콩, 녹두 등
- `곡류`: 밀, 듀럼밀, 메밀, 쓴메밀, 보리, 호밀 등
- `과일·채소`: 복숭아, 토마토, 사과, 키위, 망고 등
- 검사결과에 표준명이 있을 때만 선택 식품 안에서 `Pin k 2` 같은 WHO/IUIS 단백질·세부 변이를 추가합니다.

사용자 제공 joint table 1,638행과 식약처 부모 분류에 연결한 실제 재료 목록에서 현재 사용자용 섭취 식품·재료 81종, 단백질 219개, 아이소알레르겐 314개를 생성했습니다. 잣은 식약처 공식 19종 판정과 연결되고, 아몬드·캐슈처럼 19종 밖의 식품은 별도 ID로 유지됩니다. 난류·유제품·수산물·육류도 달걀·치즈·흰다리새우·굴처럼 실제 재료 단위로 선택하되 식약처 부모 분류 보호를 유지합니다. 확장 식품의 실제 메뉴 데이터가 없으면 후보로 단정하지 않고 `정보 부족/확인 필요`를 유지합니다. 선택은 다른 프로필 조건과 함께 이 브라우저에 4일간만 저장됩니다.

원본 CSV를 갱신한 뒤 카탈로그를 다시 만들려면 다음을 실행합니다.

```bash
npm run data:food-sources -- "C:\\path\\to\\jointtable.csv"
```

## 주변 식당 추천 데모

하단의 `주변 추천`에서 “우유랑 땅콩 알레르기 있는데 파스타 먹고 싶어”처럼 검색할 수 있습니다.

- 자연어에서 음식과 식약처 19종 알레르기를 분리하고 저장된 내 조건과 합칩니다.
- 카카오 장소의 거리·주소·전화·좌표를 사용합니다.
- 카카오 식당 ID가 우리 메뉴 DB와 정확히 일치할 때만 메뉴별 후보·제외 수를 계산합니다.
- 식당을 누르면 지도 중심, 활성 마커, 식당 상세와 실제 메뉴 목록이 함께 바뀝니다.
- 실제 메뉴가 연결되지 않은 카카오 식당은 `정보 부족`으로 표시하며 안전 후보를 만들지 않습니다.

현재는 목데이터로 전체 흐름을 확인할 수 있습니다. 카카오 키 설정과 실제 메뉴 확보 전략은 [docs/restaurant-recommendations.md](docs/restaurant-recommendations.md)를 참고하세요.

## 목데이터 / 실사용 데모 전환

스캔 화면에서 요청마다 연결 방식을 바꿀 수 있습니다.

- `목데이터 데모`: 사진과 외부 API 없이 내장 메뉴, 메뉴젠 XML fixture, C002 fixture, WHO/IUIS snapshot을 사용합니다.
- `실사용 데모`: 실제 사진을 Bedrock에 보내고 메뉴 상세에서 메뉴젠·C002·WHO/IUIS 실연동을 요청합니다. 키 또는 호출이 실패해도 목데이터로 조용히 대체하지 않고 화면에 실패 출처와 메시지를 표시합니다.

두 모드 모두 스캔이 성공하면 곧바로 `내 조건` 단계로 이동합니다. 모드 선택은 클라이언트 요청에 포함되므로 서버를 재시작하지 않고 왕복 전환할 수 있습니다.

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

`rda-menugen`과 `mfds-c002` 모두 `healthy: true`, `mode: "live"`가 나와야 두 키와 응답 구조 검증이 완료된 것입니다. 앱의 명시적 `실사용 데모` 요청에서는 키가 없거나 API가 실패해도 fixture로 폴백하지 않습니다. 환경변수 `hybrid`는 모드가 없는 기존 서버 호출에만 호환용으로 남아 있습니다. WHO/IUIS는 키 없이 공식 base allergen CSV를 동기화하고, 업로드한 joint table에서 식약처 19종용 136개 단백질·187개 아이소알레르겐과 식품 우선 선택용 81종·219개 단백질·314개 아이소알레르겐을 각각 생성해 사용합니다. 자세한 계약과 한계는 [docs/integrations.md](docs/integrations.md)를 참고하세요.

## 검증

```bash
npm run check
npm run build
docker compose up --build -d
```

요구사항은 [docs/requirements.md](docs/requirements.md), API는 [docs/api.md](docs/api.md), 기술 선택 근거는 [docs/decision_log](docs/decision_log)에서 확인할 수 있습니다.

## 운영 전 교체 항목

- JSON 파일 저장소 → DynamoDB 단일 테이블
- URL 접근 방식 → 권한이 필요한 운영 인증
- 기본 데모 메뉴 → 검증된 매장 데이터
- 브라우저 음성 → Polly 캐시 및 접근성 당사자 테스트
- 단일 프로세스 폴링 → 운영 트래픽에 맞춘 이벤트/메시징 구조
- 메뉴젠·WHO/IUIS 조회 캐시 → 주기적 동기화 작업과 버전 고정 snapshot

이 서비스는 의료 조언이나 무알레르기 보증을 제공하지 않습니다. 심각한 알레르기가 있다면 주문 전 직원에게 직접 확인해야 합니다.
