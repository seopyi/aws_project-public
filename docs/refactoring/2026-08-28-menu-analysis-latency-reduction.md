## Refactor Plan: 메뉴 분석 체감 지연 최소화

### Current State

- 공개 배포에서 저장된 음식 지식을 재사용한 합성 메뉴판 4개 분석은 `/api/scan` 3.88~4.29초, `/api/judge` 약 0.11초였다.
- 이전 운영 기록에서 신규 메뉴 3개의 전체 분석은 14.34초와 23.82초였다. 신규 음식 설명 생성과 Guardrail 재시도가 긴 꼬리 지연을 만든다.
- 현재 순서는 이미지 업로드 → CLOVA OCR → Bedrock 메뉴 구조화 → PostgreSQL 음식 지식 조회 → 누락 음식 지식 Bedrock 생성 → 기준 데이터 알레르겐 해석 → 저장 → 별도 판정 API 호출이다.
- `generateMissingKnowledge`는 메뉴 3개 단위의 Bedrock 요청을 `for` 루프에서 직렬 실행한다. 누락 메뉴가 많을수록 호출 시간이 합산된다.
- 단계별 시간, Bedrock `metrics.latencyMs`, 입력·출력 토큰, 캐시 적중을 기록하지 않아 실제 병목 비율과 p50/p95를 아직 분리 측정하지 못했다.
- Nova 2 Lite는 일반 Prompt Caching을 지원하지만 AWS의 Latency Optimized Inference 지원 모델 목록에는 없다. 따라서 `performanceConfig.latency=optimized`만 추가하는 방법은 현재 모델에서 사용할 수 없다.

### Target State

- 제안 성능 목표:
  - 저장된 음식 또는 공식 카탈로그 메뉴: 결과 첫 표시 p50 3초 이하, p95 5초 이하.
  - 처음 보는 메뉴: 메뉴명·가격·알레르기 확인 상태 첫 표시 p95 5초 이하.
  - 신규 메뉴의 맛·먹는 법·다국어 상세 보강: p95 10초 이하에서 점진적으로 완료.
- 정확도·안전 기준:
  - 기존 OCR 평가의 메뉴명 precision/recall과 가격 정확도를 낮추지 않는다.
  - 빠른 경로가 확신하지 못하면 현재 CLOVA+Bedrock 경로로 자동 복귀한다.
  - 상세 생성 전에는 알레르기 안전 후보를 만들지 않고 `재료 확인 필요` 상태를 유지한다.
- 사용자는 첫 결과를 먼저 보고, 상세 설명이 준비되는 동안 화면을 사용할 수 있다.

### Affected Files

| File | Change Type | Dependencies |
|------|-------------|--------------|
| `lib/scan/types.ts` | modify | 단계 시간과 점진적 결과의 내부 계약 |
| `lib/scan.ts` | modify | 단계 계측, 빠른 경로 선택, 상세 보강 조율 |
| `lib/scan/bedrock.ts` | modify | Bedrock 지연·토큰 계측, 제한된 병렬 배치, Prompt Caching 검증 |
| `lib/integrations/clova-ocr.ts` | modify | OCR 시간 계측, 고신뢰도 필드 계약 |
| `lib/scan/fast-extraction.ts` | create | OCR 좌표 기반 행·메뉴명·가격 결합 fast path |
| `app/api/scan/route.ts` | modify | `Server-Timing`, 첫 결과 응답 계약, 서버 판정 통합 여부 |
| `app/api/scan-observations/[observationId]/details/route.ts` | create | 신규 메뉴 상세 보강 상태 조회 또는 완료 응답 |
| `components/hooks/useCustomerMenuAnalysis.ts` | modify | 첫 결과 즉시 표시, 상세 보강 갱신, 실패 시 현재 결과 유지 |
| `components/CustomerApp.tsx` | modify | 상세 정보 준비 중 상태를 메뉴별로 표시 |
| `scripts/evaluate-ocr.ts` | modify | 경로별 정확도와 p50/p95 비교 |
| `tests/scan-pipeline-dependencies.test.ts` | modify | 호출 순서, fallback, 부분 결과 계약 |
| `tests/scan-guardrail-scope.test.ts` | modify | 병렬 배치와 개별 Guardrail 복구 계약 |
| `tests/scan-fast-extraction.test.ts` | create | OCR 행 결합, 모호한 배치 fallback |
| `tests/menu-experience.test.ts` | modify | 상세 준비 전 안전 문구와 완료 갱신 |
| `infra/assets/ec2/deploy.sh` | modify | fast path·점진 보강을 즉시 끌 수 있는 운영 플래그 |
| `docs/requirements.md` | modify | 응답 성능 목표와 점진적 상세 계약 |

### Execution Plan

#### Phase 1: 측정 계약과 기준선

- [ ] `ScanTiming`과 단계명을 내부 타입으로 정의한다: 업로드 파싱, OCR, 메뉴 구조화, 지식 조회, 지식 생성, 알레르겐 해석, 저장, 판정.
- [ ] Bedrock 응답의 `metrics.latencyMs`, 입력·출력 토큰, 캐시 읽기·쓰기 토큰을 메뉴명이나 이미지 내용 없이 구조화 로그로 남긴다.
- [ ] `/api/scan`에 `Server-Timing` 헤더를 추가하고 클라이언트 전체 경과 시간과 비교한다.
- [ ] 대표 사진 최소 20장으로 기존 경로를 3회씩 실행해 warm/cold p50·p95와 OCR 정확도를 기록한다.
- [ ] Verify: 기존 `scripts/evaluate-ocr.ts` 결과와 운영 합성 메뉴판 결과가 같은 메뉴명·가격을 반환하고, 모든 요청에 단계 시간이 남는지 확인한다.

#### Phase 2: 낮은 위험의 즉시 최적화

- [ ] 사진을 한 번만 읽어 OCR과 Bedrock에 같은 byte buffer를 전달한다.
- [ ] 모바일 원본은 회전 정보를 반영한 뒤 여러 장축·품질 후보로 축소해 전송량을 줄인다. 해상도 값은 미리 고정하지 않고 Phase 1 평가에서 정확도가 유지되는 가장 작은 후보를 선택한다.
- [ ] 누락 음식 지식 배치를 최대 동시 2개로 제한해 병렬 처리한다. Guardrail이 개입한 배치만 기존 개별 재시도를 사용한다.
- [ ] Nova 2 Lite의 반복되는 긴 지식 생성 system prompt에 명시적 cache checkpoint를 A/B 검증한다. AWS 문서상 Nova 2 Lite는 최소 1K 토큰, 최대 4 checkpoint, 5분 TTL의 Prompt Caching을 지원한다.
- [ ] `/api/judge` 왕복은 `/api/scan` 서버 내부 판정으로 합칠지 측정 후 결정한다. 현재 약 0.1초라 우선순위는 낮다.
- [ ] Verify: 전체 단위 테스트, 프로덕션 빌드, 20장 평가에서 정확도 비열화와 p50·p95 변화를 비교한다.

#### Phase 3: 첫 결과와 상세 보강 분리

- [ ] OCR·메뉴 구조화와 기존 음식 지식 조회가 끝나면 메뉴명·가격·현재 가능한 알레르기 확인 상태를 먼저 저장하고 반환한다.
- [ ] 신규 메뉴의 네 언어 설명·문화 가이드는 별도 상세 보강 단계로 실행한다. 클라이언트는 관찰 ID로 완료 상태를 받아 메뉴 카드만 갱신한다.
- [ ] 보강 실패나 시간 초과가 나도 첫 결과는 유지하고 상세만 `준비 중` 또는 `직원 확인 필요`로 남긴다.
- [ ] 기존의 “모든 메뉴를 한 번에 보강” 결정은 데이터 완전성 요구를 유지하되 화면 차단만 없애는 것으로 갱신한다.
- [ ] Verify: 신규 메뉴 생성이 20초 걸려도 첫 결과가 목표 시간 안에 표시되고, 완료 후 새로고침 없이 상세가 채워지는지 확인한다.

#### Phase 4: 고신뢰도 OCR fast path

- [ ] CLOVA의 글자 신뢰도와 좌표로 같은 행을 묶고 가격 패턴을 메뉴명과 결합하는 결정적 파서를 만든다.
- [ ] 메뉴명과 가격 양쪽이 높은 신뢰도로 결합되고 행 충돌이 없을 때만 Bedrock 이미지 구조화 호출을 생략한다.
- [ ] 다단 메뉴판, 세로쓰기, 가격 누락, 행 중첩, 낮은 OCR 신뢰도는 현재 Bedrock 경로로 자동 fallback한다.
- [ ] fast path와 기존 경로의 메뉴명 precision/recall·가격 정확도를 사진별로 비교한다.
- [ ] Verify: 정확도 하락 0건인 고신뢰도 부분집합에서만 fast path가 활성화되고 첫 결과 p50이 목표에 도달하는지 확인한다.

#### Phase 5: 모델·용량 A/B와 정리

- [ ] Nova 2 Lite, Nova Lite v1, 현재 CLOVA+Bedrock 조합을 같은 사진·프롬프트·출력 계약으로 비교한다. 모델 변경은 속도뿐 아니라 한글 메뉴명·가격 정확도로 결정한다.
- [ ] Priority service tier와 Provisioned Throughput은 트래픽이 많아 표준 on-demand의 대기·throttling이 p95를 악화한다는 측정이 있을 때만 검토한다.
- [ ] AWS Latency Optimized Inference는 Nova 2 Lite 지원이 확인되기 전에는 적용하지 않는다.
- [ ] 사용하지 않는 동기 보강 코드와 임시 플래그를 정리하고 요구사항·결정 기록에 측정값을 남긴다.
- [ ] Verify: `npm run check`, `npm run build`, 인프라 검사, 배포 스모크 테스트, 실제 브라우저 흐름, CloudWatch p50·p95 확인.

### Rollback Plan

If something fails:

1. `SCAN_FAST_OCR_ENABLED=false`로 OCR fast path를 끄고 현재 CLOVA+Bedrock 구조화 경로로 복귀한다.
2. `SCAN_PROGRESSIVE_ENRICHMENT_ENABLED=false`로 첫 결과·상세 분리를 끄고 현재 단일 응답 계약을 사용한다.
3. `SCAN_KNOWLEDGE_CONCURRENCY=1`로 지식 생성을 기존 직렬 처리로 되돌린다.
4. 이미지 축소 정확도가 떨어지면 원본 업로드를 사용하고 축소 후보를 재평가한다.
5. 새 컨테이너의 공개 상태 확인이 실패하면 현재 무중단 배포 절차가 기존 컨테이너를 유지하도록 한다.

### Risks

- OCR fast path는 복잡한 메뉴판에서 잘못된 행을 묶을 수 있다. 높은 신뢰도·가격 결합·충돌 없음 조건을 모두 만족할 때만 사용하고 평가셋으로 제한한다.
- Bedrock 병렬 호출은 throttling과 비용 순간치를 높일 수 있다. 동시 2개로 제한하고 throttling 시 직렬 fallback한다.
- 점진적 상세는 현재 단일 `/api/scan` 계약과 UI 상태를 바꾼다. 첫 결과를 DB에 먼저 저장하고 멱등한 상세 갱신을 사용한다.
- 이미지 축소는 작은 한글의 OCR recall을 낮출 수 있다. 원본을 무조건 버리지 않고 해상도 후보를 측정해 선택한다.
- Prompt Caching은 5분 TTL과 반복 prefix가 있어야 이득이 있으므로 cold-start 최악 시간을 해결하지 못한다.
- 모델 교체는 속도가 빨라도 메뉴명·가격 정확도와 Guardrail 동작이 달라질 수 있어 측정 전 전환하지 않는다.

### References

- [Amazon Bedrock Converse API](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_Converse.html)
- [Amazon Bedrock Prompt Caching](https://docs.aws.amazon.com/bedrock/latest/userguide/prompt-caching.html)
- [Amazon Bedrock Latency Optimized Inference](https://docs.aws.amazon.com/bedrock/latest/userguide/latency-optimized-inference.html)
- [Amazon Bedrock Capacity and Performance](https://docs.aws.amazon.com/bedrock/latest/userguide/capacity-limits-cost-optimization.html)
- [CLOVA OCR API](https://api.ncloud-docs.com/docs/en/ai-application-service-ocr)
