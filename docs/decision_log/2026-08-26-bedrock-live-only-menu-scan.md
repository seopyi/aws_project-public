# Bedrock 실연동 전용 메뉴판 스캔

## Problem

고객 홈에 `목데이터 데모`와 `실사용 데모` 선택이 함께 노출됐고 `/api/scan`도 클라이언트가 보낸 `fixture|live` 값을 실행 모드로 채택했다. 실제 연동 상태를 검증하는 단계에서 목데이터 성공이 제품 동작처럼 보일 수 있었고, 사용자는 고객 화면에서 데모 선택을 제거하고 실제 Bedrock 연결을 직접 확인하도록 요구했다.

## Evidence

- 변경 전 `CustomerApp`의 초기 모드는 `fixture`였고 홈에서 두 모드를 선택할 수 있었다.
- 변경 전 `/api/scan`은 multipart `mode`를 필수로 받아 `analyzeMenu`에 그대로 전달했다.
- 로컬 환경에는 Bedrock 모델 ID·리전·Bearer 인증이 설정돼 있었으며 키 값은 출력하거나 기록하지 않았다.
- 한글 4개 메뉴와 가격·상호·전화번호·주소가 선명한 합성 메뉴판 한 장으로 실제 Bedrock 호출을 수행했다.

## Goal

고객 스캔을 실제 메뉴판 사진과 Bedrock 한 경로로 고정하고, fixture는 외부 장애와 코드 회귀를 재현하는 자동 테스트 내부에만 남긴다. 실제 호출의 성공 여부와 OCR 한계를 측정 결과 그대로 기록한다.

## Requirements

- 홈에서 목데이터/실사용 데모 선택 UI를 제거한다.
- 사진 선택 전에는 스캔하지 않고 실제 이미지가 반드시 필요하도록 한다.
- `/api/scan`은 클라이언트의 `mode=fixture` 요청을 실행하지 않고 항상 `live`로 분석한다.
- 단위 테스트가 사용하는 fixture 함수와 고정 입력은 유지한다.
- Bedrock 추출값은 메뉴명·가격·사진에 보이는 매장 단서로 제한하고 재료·알레르기를 생성하지 않는다.
- 실제 호출의 오독을 성공으로 포장하지 않는다.

## Alternatives

1. **홈에서 선택기만 숨김**: UI는 단순해지지만 직접 API 요청으로 fixture 스캔을 실행할 수 있다.
2. **배포 환경변수로 live 강제**: 환경마다 제품 계약이 달라지고 코드만으로 실행 경계를 확인하기 어렵다.
3. **고객 UI와 `/api/scan`을 모두 live-only로 변경하고 내부 테스트 fixture만 유지**: 실제 제품 경로와 테스트 격리를 동시에 명확히 할 수 있다.

## Decision

세 번째 안을 선택했다. 고객 화면은 사진 선택과 Bedrock 스캔 버튼만 제공한다. `/api/scan`은 `mode`를 읽지 않고 이미지가 없으면 400을 반환하며, 이미지가 있으면 `analyzeMenu(file, "live")`만 호출한다. `analyzeMenu(..., "fixture")`와 외부 소스 fixture는 테스트 코드에서만 유지한다.

## Trade-offs

- 사용자가 현재 결과의 출처를 혼동할 가능성은 줄지만 AWS 인증·모델·네트워크 장애 시 고객 스캔 전체가 실패한다.
- 발표용 오프라인 전체 흐름은 고객 화면에서 실행할 수 없다.
- fixture 코드가 저장소에 남아 있으므로 제품 경계가 다시 열리지 않도록 회귀 테스트가 필요하다.
- 현재 Bedrock 모델의 한글 OCR이 완전하지 않아 사람 확인 또는 별도 OCR 평가·보강이 필요하다.

## User Contribution

사용자가 사용자용 목데이터 데모는 제거하되 자동 테스트 입력은 내부에만 남기고, 현재 자격 증명으로 Bedrock이 실제 동작하는지 확인하라는 제품 기준을 정했다.

## AI Assistance

Codex가 UI·API 모드 경계를 조사해 live-only로 변경하고, 내부 fixture 회귀 테스트를 유지했다. 합성 메뉴판을 만들어 실제 Bedrock 호출을 두 차례 측정하고 정확히 읽힌 항목과 오독을 분리해 기록했다.

## Implementation

- 고객 사진 스캔: [../../components/CustomerApp.tsx](../../components/CustomerApp.tsx)
- live-only API: [../../app/api/scan/route.ts](../../app/api/scan/route.ts)
- Bedrock 이미지 구조화와 테스트 fixture: [../../lib/scan.ts](../../lib/scan.ts)
- UI/API 경계 회귀 테스트: [../../tests/customer-design-contract.test.ts](../../tests/customer-design-contract.test.ts)
- 내부 fixture 회귀 테스트: [../../tests/demo-mode.test.ts](../../tests/demo-mode.test.ts)

## Verification

- 로컬 홈 DOM: 데모 선택기 없음, `메뉴판 사진 선택` 버튼만 표시됨.
- `mode=fixture`만 보낸 `/api/scan` 요청: HTTP 400. 사진 없는 fixture 성공 경로 없음.
- 실제 Bedrock 호출: `mode=live`, `scanner=bedrock`, 성공.
- 첫 성공 호출 지연: 11,014ms. 추출된 메뉴 4개 중 가격 4개 정확, 메뉴명 2개 정확. 전화번호 정확, 상호 오독, 주소 누락.
- OCR 재대조 지시문을 강화한 두 번째 호출 지연: 9,149ms. 결과는 첫 호출과 같아 정확도 개선은 확인되지 않음.
- 재료 수는 모든 메뉴에서 0으로 유지돼 AI OCR 결과가 알레르기 성분 근거로 승격되지 않음.
- 위 수치는 합성 이미지 1장의 단일·재호출 결과이며 실제 메뉴판 전체 정확도나 성능 벤치마크가 아니다.
- TypeScript 검사와 표적 UI/모드 테스트: Passed.
- 전체 자동 검사: 177개 중 166 Passed, 11 Skipped, 0 Failed.
- Next.js 프로덕션 빌드: Passed.

## Result

고객 메뉴판 스캔은 화면과 API 모두 Bedrock live 한 경로만 사용한다. 실제 인증과 모델 호출은 성공했지만 한글 메뉴명 정확도는 이 표본에서 2/4에 그쳤다. 따라서 현재 상태는 “Bedrock 연동 성공”이지 “OCR 품질 검증 완료”가 아니며, 추출 메뉴는 계속 미검증·성분 미확인으로 처리한다.

## Failed Attempts and Changes

- 브라우저 캡처 파일을 `.png`/`image/png`로 보냈지만 실제 바이트가 JPEG여서 Bedrock이 MIME 불일치로 거부했다. 실제 MIME을 `image/jpeg`로 맞춘 뒤 호출이 성공했다.
- 추측 금지·음절 재대조 지시문을 추가했지만 같은 오독이 반복돼 프롬프트만으로 개선됐다고 주장하지 않는다.

## Remaining Risks

- 실제 촬영 사진 여러 장과 사람이 작성한 정답 manifest로 메뉴명 precision·recall·F1, 가격·매장 단서 정확도, p50·p95 지연을 측정해야 한다.
- 한글 OCR 품질이 요구 수준에 못 미치면 더 강한 Bedrock 모델, 전용 OCR 전처리, 사용자 교정 단계의 비용·지연·정확도를 비교해야 한다.
- Bedrock 장애와 호출 제한에 대한 사용자 오류 안내와 운영 모니터링이 필요하다.

## Retrospective

실제 연결 여부와 OCR 정확도는 별개의 검증 항목이다. live-only 전환으로 데이터 출처는 단순해졌지만, 실제 호출에서 오독을 측정함으로써 모델 연결 성공을 품질 성공으로 오해하지 않는 근거를 확보했다.
