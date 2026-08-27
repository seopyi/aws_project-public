## Refactor Plan: `eatsok/design` 시각 요소 선별 적용

### Current State

`seopyi`는 최신 메뉴 분석·알레르기 전용 프로필·AWS 배포 계약을 보유하고 있다. `eatsok/design`은 공통 기준 `9127979`에서 갈라져 판정 도장, 결과 카드 정보 계층, 접힌 상세 영역과 광범위한 브랜드·다국어·개발 목업 변경을 함께 담고 있다.

### Target State

현재 기능·API·저장·프로필 계약을 그대로 유지하면서 판정 색상 토큰, 판정 도장, 결과 카드의 시각적 계층과 접힌 상세 영역만 적용한다. 브랜드 이름, 개발 목업, 배포 설정, 백엔드와 주변 검색 동작은 변경하지 않는다.

### Affected Files

| File | Change Type | Dependencies |
|------|-------------|--------------|
| `app/eatsafe-theme.css` | modify | 판정 색상과 그림자 토큰 |
| `app/eatsafe-components.css` | modify | 판정 도장과 Disclosure 공통 스타일 |
| `components/ui/EatSafePrimitives.tsx` | modify | `VerdictStamp`, `Disclosure` |
| `app/customer-theme.css` | modify | 메뉴 카드 판정 띠와 정보 계층 |
| `components/CustomerApp.tsx` | modify | 현재 데이터 계약 위에 공통 메뉴 카드 렌더러 적용 |
| `tests/customer-design-contract.test.ts` | modify | 디자인 적용 및 기능 경계 회귀 검사 |
| `docs/decision_log/*` | create/modify | 선별 적용 결정과 검증 결과 기록 |

### Execution Plan

#### Phase 1: 공통 시각 체계
- [x] Step 1.1: 디자인 브랜치의 판정 토큰과 공통 프리미티브를 이식한다.
- [x] Step 1.2: 불필요한 등장 애니메이션은 제거하고 reduced-motion 계약을 유지한다.
- [x] Verify: 타입 검사와 디자인 계약 표적 테스트를 실행한다.

#### Phase 2: 결과 카드
- [x] Step 2.1: 메뉴 분석 탭과 결과 화면이 동일한 카드 표현을 사용하게 한다.
- [x] Step 2.2: 판정·이유·직원 확인은 기본 노출하고 설명·재료·가격은 접힌 상세 영역에 둔다.
- [x] Step 2.3: 메뉴 분석 탭의 임의 3개 제한을 없애되 분석·판정·저장 배열은 변경하지 않는다.
- [x] Verify: 타입 검사, CustomerApp 계약 테스트, 전체 단위 테스트를 실행한다.

#### Phase 3: 검증과 기록
- [x] Step 3.1: 프로덕션 빌드를 실행한다.
- [x] Step 3.2: API·저장·프로필·배포 파일이 변경되지 않았는지 diff를 확인한다.
- [x] Step 3.3: 결정 기록에 포함·제외 범위와 실제 검증 결과를 남긴다.

### Rollback Plan

1. `codex/design-refresh`의 단계별 커밋을 되돌린다.
2. 시각 문제가 있으면 CustomerApp보다 공통 프리미티브와 CSS 커밋부터 제거한다.
3. 기능 회귀가 발견되면 `seopyi`와 비교해 UI 외 파일 변경을 0으로 복구한다.

### Risks

- 디자인 브랜치의 `CustomerApp.tsx`를 통째로 복사하면 최신 온보딩과 알레르기 전용 계약을 잃을 수 있어 수동 이식한다.
- 접힌 상세 영역이 안전 안내까지 숨기지 않도록 판정·이유·직원 확인 CTA는 항상 노출한다.
- 디자인 브랜치의 브랜드 변경과 개발 목업은 이번 범위에서 제외한다.
