# API 계약

| Method | Path | 용도 |
|---|---|---|
| `POST` | `/api/scan` | multipart `mode=fixture|live`; fixture는 고정 메뉴, live는 필수 이미지로 Bedrock 구조화 |
| `GET` | `/api/menu/{storeId}` | 매장 메뉴와 최신 검증 상태 조회 |
| `POST` | `/api/judge` | 메뉴 배열과 프로필을 `safe/ask/avoid`로 판정 |
| `POST` | `/api/allergens/analyze` | `dataMode=fixture|live`를 포함해 음식명·VLM 재료를 메뉴젠(주)·C002(보조)·Ingredient DB·공식 19종으로 분석하고 WHO/IUIS 상세를 추가 |
| `GET` | `/api/allergens/iuis` | 프로필 선택용 식약처 19종별 WHO/IUIS 단백질·아이소알레르겐·연구 근거와 카탈로그 메타데이터 조회 |
| `GET` | `/api/integrations/health` | 메뉴젠·C002 키의 실응답과 WHO/IUIS 동기화 상태 검사; 키 값은 반환하지 않음 |
| `GET` | `/api/restaurants/recommend` | `query`, `lat`, `lng`, `allergies`, `mode`로 카카오 장소를 검색하고 place id 기준 우리 메뉴 DB 추천을 반환 |
| `GET` | `/api/kakao/config` | 지도 표시용 도메인 제한 JavaScript 키의 설정 여부와 SDK 로드 값을 반환 |
| `GET/POST` | `/api/questions` | 매장 질문 목록 조회/고객 질문 생성 |
| `GET` | `/api/questions/{questionId}` | 3초 폴링용 질문 상태 조회 |
| `POST` | `/api/questions/{questionId}/answer` | 사장님 예/아니오 답변 저장 및 메뉴 검증 반영 |
| `POST` | `/api/menu/{storeId}/{menuId}/verify` | 메뉴 전체 검증 처리 |
| `GET` | `/api/speech` | Polly MP3 또는 브라우저 음성 폴백 모드 반환 |
| `GET` | `/api/stores/{storeId}/qr` | 손님 URL QR SVG 생성 |
| `POST` | `/api/demo/reset` | 데모 데이터 초기화 |
| `GET` | `/api/health` | 컨테이너 헬스체크 |

런타임 상태는 기본적으로 `runtime/state.json`에 저장되며 Docker에서는 named volume에 유지된다. 단일 프로세스 데모 저장소이므로 다중 인스턴스 운영 전에는 DynamoDB로 교체해야 한다.

`fixture`와 `live`는 요청 단위의 강제 모드다. `live`에서 외부 키가 없거나 호출이 실패하면 fixture로 대체하지 않고 각 소스의 `healthy: false`와 오류 메시지를 반환한다.
