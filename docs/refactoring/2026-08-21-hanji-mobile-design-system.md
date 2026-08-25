## Refactor Plan: 한지·야간 모바일 디자인 시스템 적용

### Current State

고객 웹앱은 `CustomerApp`이 스캔, 프로필, 결과, 주변 추천 상태를 소유하고 각 하위 컴포넌트가 `app/globals.css`의 전역 클래스에 의존한다. 기능과 4개 언어 UI 번역은 이미 연결돼 있지만, 시각 언어는 주황색 중심의 랜딩 페이지와 검은 카메라 카드가 섞여 있어 첨부된 한지 아이보리·솔잎 초록·먹색 남색 디자인과 다르다. `app/globals.css`는 약 1,180줄이며 현재 작업 트리에 다른 기능 변경도 많이 겹쳐 있으므로 대규모 덮어쓰기는 충돌 위험이 높다.

첨부된 `theme.css`, `components.css`, `primitives.tsx`, `tokens.ts`, `tailwind.config.ts`, `DESIGN.md`는 시각 참고 자료로 사용한다. 현재 프로젝트에는 Tailwind가 없고 첨부 React 파일의 import 경로도 현재 구조와 맞지 않으므로 그대로 복사하지 않는다.

### Target State

- 고객 앱은 최대 440px의 모바일 셸 안에서 동작하고 데스크톱에서는 중앙에 배치한다.
- 홈, 프로필, 주변 추천은 한지 아이보리 배경과 솔잎 초록 CTA를 사용하는 `day` 테마로 표시한다.
- 분석 진행 오버레이와 결과 화면은 먹색 남색 배경과 황금색 CTA를 사용하는 `night` 테마로 표시한다.
- 공통 카드, 상태 배지, 재료 칩, 아이콘 타일, 버튼, 하단 탭은 동일한 CSS 토큰을 사용한다.
- 하단 중앙 촬영 버튼을 가장 강하게 강조하되 현재 홈·주변·촬영·프로필 기능과 이벤트는 그대로 유지한다.
- 다국어 JSON, 스캔/API/DB/알레르기 판정, 위치 권한, 브라우저 저장 방식은 변경하지 않는다.
- 새 스타일은 `.app-shell` 아래로 한정해 `/partner` 화면과 기존 운영자 UI에는 영향을 주지 않는다.

### Affected Files

| File | Change Type | Dependencies |
|------|-------------|--------------|
| `app/customer-theme.css` | create | 첨부 디자인 토큰, 기존 `globals.css` 클래스 |
| `app/layout.tsx` | modify | `customer-theme.css`를 `globals.css` 다음에 한 번만 로드 |
| `components/ui/EatSafeIcons.tsx` | create | 주요 내비게이션·CTA용 일관된 SVG 아이콘 |
| `components/CustomerBottomNav.tsx` | create | `AppStep`, 번역 함수, 촬영 동작 |
| `components/CustomerApp.tsx` | modify | 화면 상태별 `data-theme`, 홈/분석/결과 레이아웃, 하단 탭 |
| `components/AppHeader.tsx` | modify | 한지 테마 워드마크, 언어 선택기, 기존 링크 |
| `components/NearbyRestaurantExplorer.tsx` | modify if needed | 지도 높이와 테마 구분용 최소 래퍼/상태 클래스만 추가 |
| `components/SafetyConsentGate.tsx` | modify if needed | 디자인 토큰 적용에 필요한 최소 클래스만 추가 |
| `tests/customer-design-contract.test.ts` | create | 테마 상태·하단 탭·스타일 import 계약 검사 |
| `docs/decision_log/2026-08-21-hanji-day-night-customer-ui.md` | create | 디자인 시스템 선택과 기능 경계 기록 |
| `docs/decision_log/README.md` | modify | 새 결정 기록 인덱스 추가 |

### Execution Plan

#### Phase 1: Design Tokens and Style Boundary

- [ ] Step 1.1: `app/customer-theme.css`에 한지, 먹색, 솔잎, 황금, 상태색, 간격, 라운드, 그림자, 모바일 폭 토큰을 정의한다.
- [ ] Step 1.2: `day`와 `night` 값을 `.app-shell[data-theme]`로 한정하고 전역 `body`나 `/partner` 토큰은 덮어쓰지 않는다.
- [ ] Step 1.3: `app/layout.tsx`에서 기존 `globals.css` 다음에 새 스타일을 불러 CSS 우선순위를 고정한다.
- [ ] Verify: `npm run typecheck`와 `npm run build`로 Next.js 16의 CSS 로딩 및 순서가 유효한지 확인한다.

#### Phase 2: Shared Visual Primitives

- [ ] Step 2.1: `components/ui/EatSafeIcons.tsx`에 홈, 위치, 카메라, 프로필, 언어, 닫기 등 주요 동작 아이콘을 `currentColor` 기반 SVG로 만든다.
- [ ] Step 2.2: `components/CustomerBottomNav.tsx`로 현재 하단 내비게이션을 추출하고 중앙 촬영 FAB, 활성 상태, `aria-current`, 안전 영역 패딩을 보존한다.
- [ ] Step 2.3: 공통 버튼·카드·배지·칩·타일 스타일을 기존 클래스에 매핑해 하위 화면을 한 번에 통일한다.
- [ ] Verify: TypeScript 검사와 소스 계약 테스트로 아이콘/탭 props 및 접근성 속성을 확인한다.

#### Phase 3: Customer Journey Integration

- [ ] Step 3.1: `CustomerApp.tsx` 루트에 화면 상태 기반 `data-theme`와 `data-screen`을 연결한다. 홈·프로필·주변은 `day`, 결과는 `night`, 로딩 오버레이는 별도의 야간 처리 상태로 표시한다.
- [ ] Step 3.2: 홈을 워드마크, 3단계 안내, 큰 촬영 CTA, 모드 선택, 최근/현재 흐름 카드가 읽히는 모바일 우선 구조로 재배치하되 기존 파일 선택·목데이터·실사용 이벤트를 그대로 사용한다.
- [ ] Step 3.3: 결과 화면은 남색 표면 위에 분석 단계, 판정 요약, 메뉴 행, 직원 확인 CTA가 같은 계층으로 보이게 조정한다. `safe/ask/avoid` 판정 의미와 문구는 바꾸지 않는다.
- [ ] Step 3.4: `AppHeader`를 작은 워드마크와 언어 버튼 중심으로 정리하고 운영자 포털 링크 동작은 유지한다.
- [ ] Step 3.5: 기존 하단 탭 JSX를 `CustomerBottomNav`로 교체하고 홈·주변·촬영·프로필 이동 동작을 회귀 확인한다.
- [ ] Verify: `npm run typecheck`, i18n 테스트, 기존 고객 UI 하드코딩 검사로 기능 및 번역 경계를 확인한다.

#### Phase 4: Supporting Screens and Responsive Polish

- [ ] Step 4.1: 프로필 선택기, 동의 모달, 빠른 프로필 편집기, 상세 모달, 직원 확인 카드에 토큰 기반 표면·버튼·칩 스타일을 적용한다.
- [ ] Step 4.2: 주변 추천의 지도 고정 높이, 검색 카드, 추천 목록, 바텀시트가 새 헤더와 하단 탭 사이에서 잘리지 않게 조정한다.
- [ ] Step 4.3: 360px, 390px, 440px 폭과 `100dvh`, `env(safe-area-inset-bottom)`을 기준으로 여백·폰트·터치 영역을 정리한다.
- [ ] Step 4.4: 영어·일본어·중국어의 긴 문구가 버튼과 탭에서 잘리지 않도록 줄바꿈과 최소 너비를 조정한다.
- [ ] Step 4.5: `prefers-reduced-motion`과 `focus-visible`을 유지하고 day/night 모두에서 상태색 대비를 확인한다.
- [ ] Verify: 동의 → 홈 → 프로필 → 결과 상세 → 주변 추천 → 직원 확인 흐름을 네 언어에서 확인한다.

#### Phase 5: Tests and Evidence

- [ ] Step 5.1: `tests/customer-design-contract.test.ts`에서 스타일 import, `data-theme`, 중앙 촬영 탭, 접근성 속성이 유지되는지 검사한다.
- [ ] Step 5.2: 기존 `tests/i18n.test.ts`와 `tests/ui-i18n-source.test.ts`를 실행해 디자인 변경으로 UI 번역이 역행하지 않았는지 확인한다.
- [ ] Step 5.3: 전체 테스트, 앱 타입 검사, 프로덕션 빌드, `git diff --check`를 실행한다.
- [ ] Step 5.4: 실행 화면에서 홈(day), 분석 진행(night overlay), 결과(night), 주변(day), 동의/상세 바텀시트의 스크린샷과 콘솔 오류를 확인한다.
- [ ] Step 5.5: `engineering-decision-log` 절차로 디자인 시스템을 별도 CSS 계층으로 둔 이유, Tailwind를 도입하지 않은 이유, 기능/판정 불변 경계를 기록한다.

최종 검증 명령:

- `npm run typecheck`
- `node --import tsx --test tests/i18n.test.ts tests/ui-i18n-source.test.ts tests/customer-design-contract.test.ts`
- `npm test`
- `npm run build`
- `git diff --check`

### Rollback Plan

If something fails:

1. `app/layout.tsx`의 `customer-theme.css` import를 제거하면 새 시각 계층을 즉시 비활성화하고 기존 화면으로 복귀할 수 있다.
2. `CustomerApp.tsx`의 `data-theme`와 `CustomerBottomNav` 연결을 기존 JSX로 되돌린다. API, 프로필 저장, 번역 JSON, DB 계약은 건드리지 않으므로 데이터 롤백은 필요 없다.
3. 특정 화면만 깨지면 새 CSS의 해당 `.app-shell[data-screen]` 블록만 비활성화해 다른 화면의 디자인은 유지한다.
4. 현재 작업 트리의 사용자 변경은 되돌리지 않고 이번 작업에서 추가한 파일과 정확한 패치만 대상으로 복구한다.

### Risks

- 기존 `globals.css`의 높은 구체성과 새 스타일이 충돌할 수 있다. 모든 새 규칙을 `.app-shell` 및 화면 상태 아래로 한정하고 import 순서를 고정한다.
- 결과 화면의 야간 테마에서 안전·주의·회피 상태색 의미가 약해질 수 있다. 배지 배경과 전경 대비를 별도 토큰으로 유지한다.
- 지도 화면은 고정 헤더·하단 탭과 높이 계산이 결합돼 있다. `map-step` 계산을 새 높이에 맞추고 실제 모바일 높이에서 확인한다.
- 번역 길이 차이로 버튼과 하단 탭이 넘칠 수 있다. 네 언어를 같은 폭에서 검증하고 글자 축소보다 줄바꿈·유연 레이아웃을 우선한다.
- 첨부 디자인의 Tailwind/React 샘플을 그대로 가져오면 미사용 의존성과 잘못된 import가 생긴다. CSS 토큰과 시각 원칙만 현재 Next.js 구조에 맞춰 재구현한다.
- 작업 트리가 이미 매우 더럽고 관련 UI 파일도 수정돼 있다. 현재 파일을 기준으로 작은 패치를 적용하고 무관한 변경을 정리하거나 되돌리지 않는다.
