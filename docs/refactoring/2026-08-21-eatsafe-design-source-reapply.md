## Refactor Plan: EatSafe 원본 디자인 시스템 재적용

### Current State

현재 고객 웹앱은 스캔, 내 조건, 분석 결과, 주변 식당의 기능 흐름을 `components/CustomerApp.tsx`가 소유하고 있으며, 각 화면은 `app/globals.css`와 `app/customer-theme.css`의 기존 클래스에 강하게 결합돼 있다. 직전 디자인 작업에서 첨부 디자인의 색상만 참고해 `--es-*` 토큰과 약 876줄의 화면별 오버라이드를 별도로 만들었고, 첨부된 `.es-*` 컴포넌트와 `--color-*` 시맨틱 토큰은 실제 화면에 사용하지 않았다.

첨부된 `eatsafe-design` 패키지는 Tailwind가 없어도 `theme.css`와 `components.css`만으로 동작한다. 따라서 Tailwind 미설치는 현재 차이의 원인이 아니다. 패키지에는 `DESIGN.md`, CSS 토큰, React 기본 컴포넌트, 데이/나이트 참고 화면이 있지만 실제 Galmuri/DungGeunMo 폰트 파일과 별도 픽셀아트 이미지 파일은 포함돼 있지 않다.

현재 실행 화면의 기준 측정값은 다음과 같다.

- 화면 셸: 440px
- 보이는 요소: 89개
- 12px 미만 글자를 사용하는 보이는 요소: 21개
- 최소 글자 크기: 7px
- 실제 로드된 웹폰트: 0개
- 가로 넘침: 없음

원본 디자인의 글자 단계는 28/20/17/15/13/11px이고 최소값은 11px이다. 현재 기능 코드는 유지하되, 원본 디자인 토큰과 기본 컴포넌트를 실제 소스 오브 트루스로 바꾸는 작업이 필요하다.

### Target State

- 첨부 `theme.css`의 `--color-*`, 글자, 간격, 라운드, 그림자 토큰을 고객 앱에 직접 적용한다.
- 첨부 `components.css`와 `primitives.tsx`의 Screen, Card, Button, StatusBadge, AllergenChip, IconTile, StepIndicator, MenuRow, TabBar 구조를 현 프로젝트용으로 이식한다.
- 홈은 참고 화면의 앱 타이틀, 짧은 안내, 3단계 카드, 큰 촬영 CTA, 데이터 모드, 메뉴 목록 순서로 재구성한다.
- 분석 결과는 나이트 테마에서 판정 요약과 메뉴 결과를 먼저 읽도록 하고, 상세 모달은 알레르겐 비교를 설명보다 위에 둔 현재 요구를 유지한다.
- 하단 메뉴는 원본의 좌우 2개와 중앙 카메라 FAB 구조를 유지하면서 현재 기능을 홈, 주변, 촬영, 내 조건, 설정의 5개 위치로 매핑한다. 설정은 현재 기기 저장·동의 재검토·데이터 삭제 영역을 여는 가벼운 화면/패널로 연결한다.
- 주변 식당, 동의, 프로필 편집, 직원 질문 카드, 상세 모달도 같은 시맨틱 토큰과 최소 11px 글자 규칙을 사용한다.
- 스캔 API, LLM/OCR, 카카오 지도, 검색, DB, 알레르기 판정, 저장·동의 로직과 4개 언어 JSON은 변경하지 않는다.
- `/partner` 화면에는 새 디자인 토큰과 컴포넌트 스타일이 새지 않도록 고객 셸에만 적용한다.
- Tailwind는 도입하지 않는다. 원본 CSS가 독립적으로 동작하고, 지금 도입하면 빌드 체계와 클래스 변환 범위만 불필요하게 커진다.

### Affected Files

| File | Change Type | Dependencies |
|------|-------------|--------------|
| `app/eatsafe-theme.css` | create | 첨부 `src/theme/theme.css`; 고객 셸 범위로 조정 |
| `app/eatsafe-components.css` | create | 첨부 `src/components/components.css`; `.es-*` 기본 컴포넌트 |
| `app/customer-theme.css` | modify | 원본 컴포넌트에 없는 현재 앱 화면 전용 확장만 남김 |
| `app/layout.tsx` | modify | CSS import 순서, 테마 색 메타데이터 |
| `components/ui/EatSafePrimitives.tsx` | create | 첨부 `primitives.tsx`, 현재 React/TypeScript/i18n 계약 |
| `components/AppHeader.tsx` | modify | 원본 타이틀 계층과 작은 언어 선택기 |
| `components/CustomerBottomNav.tsx` | modify | 5칸 배치, 중앙 촬영 FAB, 설정 진입 |
| `components/CustomerApp.tsx` | modify | 화면 구조와 `.es-*` 컴포넌트 연결; 기존 이벤트 보존 |
| `components/NearbyRestaurantExplorer.tsx` | modify | 검색·지도·목록의 원본 카드/상태 토큰 연결 |
| `components/FoodAllergenPicker.tsx` | modify if needed | 최소 글자 크기와 원본 칩/카드 계층 적용 |
| `components/SafetyConsentGate.tsx` | modify | 최초 진입 온보딩의 원본 카드/버튼 적용 |
| `components/ProfileQuickEditor.tsx` | modify | 주변 화면 위 편집 패널의 원본 카드/버튼 적용 |
| `components/AllergenEvidencePanel.tsx` | modify | 상태 배지·칩 프리미티브 적용 |
| `components/StaffCommunicationCard.tsx` | modify if needed | 질문 카드의 버튼·표면 일치 |
| `locales/ko.json` | modify if needed | 새 설정 탭 등 누락 UI 키만 추가 |
| `locales/en.json` | modify if needed | 한국어와 동일한 키 |
| `locales/ja.json` | modify if needed | 한국어와 동일한 키 |
| `locales/zh.json` | modify if needed | 한국어와 동일한 키 |
| `tests/customer-design-contract.test.ts` | modify | 원본 토큰·프리미티브·5칸 탭 계약 검사 |
| `tests/ui-i18n-source.test.ts` | modify if needed | 새 UI 문자열의 JSON 경계 검사 |
| `docs/decision_log/2026-08-21-hanji-day-night-customer-ui.md` | modify | 참고 적용에서 원본 디자인 직접 이식으로 결정 갱신 |

### Execution Plan

#### Phase 1: Source-of-truth Tokens and Interfaces

- [ ] Step 1.1: 현재 Next.js 16의 전역 CSS와 정적 에셋 사용 규칙을 로컬 Next 문서에서 확인한다.
- [ ] Step 1.2: 첨부 `theme.css`를 `app/eatsafe-theme.css`로 이식하고 전역 `:root/body` 규칙은 `.app-shell` 범위로 조정한다.
- [ ] Step 1.3: 첨부 `components.css`를 `app/eatsafe-components.css`로 이식하며 원본 `.es-*` 이름과 시맨틱 토큰 사용을 유지한다.
- [ ] Step 1.4: `components/ui/EatSafePrimitives.tsx`에 원본 기본 컴포넌트를 옮기고 인라인 스타일과 고정 한국어 접근성 라벨을 현 프로젝트 계약에 맞게 제거한다.
- [ ] Step 1.5: `app/layout.tsx`에서 `globals.css → eatsafe-theme.css → eatsafe-components.css → customer-theme.css` 순서로 불러온다.
- [ ] Verify: `npm run typecheck`와 디자인 계약 테스트로 import와 타입을 확인한다.

#### Phase 2: Primary Journey Integration

- [ ] Step 2.1: `CustomerApp`의 홈을 원본 참고 화면 순서로 재배치하고, 기존 fixture/live 선택과 파일 입력·촬영 이벤트를 새 버튼에 그대로 연결한다.
- [ ] Step 2.2: 분석 로딩과 결과에 나이트 테마를 적용하고 StepIndicator, StatusBadge, MenuRow, AllergenChip을 실제 데이터에 연결한다.
- [ ] Step 2.3: 결과 상세의 알레르겐 비교 → 검증 상태 → 설명/문화 가이드 → 재료 → 직원 질문 순서를 유지한다.
- [ ] Step 2.4: `AppHeader`와 `CustomerBottomNav`를 원본 계층으로 교체하고 홈·주변·촬영·내 조건·설정 동작을 연결한다.
- [ ] Verify: 홈에서 fixture 스캔 후 결과까지 이동하고, 메뉴 상세과 직원 질문 카드를 열어 상태와 이벤트가 유지되는지 확인한다.

#### Phase 3: Supporting Screens

- [ ] Step 3.1: 최초 동의/온보딩, 내 조건, 빠른 편집, 설정 영역을 원본 Card/Button/Chip 스타일로 통일한다.
- [ ] Step 3.2: 주변 식당의 검색, 위치 버튼, 지도, 위험 상태, 식당 목록과 상세 서랍을 동일한 토큰으로 재구성한다.
- [ ] Step 3.3: 기존 safe/ask/avoid 및 place risk 상태를 원본 safe/caution/danger 표현에 일관되게 매핑하되 판정 의미와 문구는 변경하지 않는다.
- [ ] Step 3.4: 메뉴 상세, 알림, 로딩, 질문 카드, 바텀시트의 레이어 높이와 safe-area를 정리한다.
- [ ] Verify: 동의 → 내 조건 → 주변 검색 → 빠른 편집 → 식당 상세 → 질문 카드 흐름을 확인한다.

#### Phase 4: Typography, Assets, and Responsive Polish

- [ ] Step 4.1: 패키지에 실제 글꼴 파일이 없으므로 표시용 픽셀 폰트는 라이선스가 명확한 웹폰트 경로를 사용하되, 로드 실패 시 한글 시스템 폰트로 안전하게 폴백한다. 외부 연결 없이 재현해야 한다면 글꼴 파일 제공이 필요하다는 점을 문서화한다.
- [ ] Step 4.2: 패키지에 픽셀아트 이미지 파일이 없으므로 참고 화면에 있는 이모지/기본 아이콘을 우선 사용하고, 존재하지 않는 캐릭터 이미지를 임의 생성하지 않는다.
- [ ] Step 4.3: 모든 사용자 가독성 텍스트를 원본 최소 11px 이상으로 올리고, 장식용 아이콘 내부 숫자만 예외가 필요한지 시각 확인한다.
- [ ] Step 4.4: 360/390/440px 폭, 100dvh, safe-area, 영어·일본어·중국어 긴 문구에서 잘림과 가로 넘침을 확인한다.
- [ ] Step 4.5: `focus-visible`, 44px 이상 주요 터치 영역, `prefers-reduced-motion`을 적용한다.
- [ ] Verify: 브라우저 측정에서 최소 본문 11px, 가로 넘침 0, 로드된 표시 폰트 상태, 화면별 레이아웃을 기록한다.

#### Phase 5: Tests, Visual Evidence, and Cleanup

- [ ] Step 5.1: 디자인 계약 테스트를 원본 `--color-*`, `.es-*`, day/night, 5칸 탭, 중앙 FAB 기준으로 갱신한다.
- [ ] Step 5.2: i18n, 프로필 저장, 스캔 추출, 결과 판정, 주변 추천 관련 회귀 테스트를 실행한다.
- [ ] Step 5.3: 홈(day), 결과(night), 주변(day), 내 조건, 동의, 메뉴 상세을 390px와 440px에서 캡처하고 원본 `preview.png`와 계층·색·타입 스케일을 비교한다.
- [ ] Step 5.4: 새 디자인에서 더 이상 사용하지 않는 `customer-theme.css` 규칙만 검색해 제거한다. `globals.css`는 운영자 화면과 겹치므로 이번 단계에서 광범위 삭제하지 않는다.
- [ ] Step 5.5: 기존 디자인 결정 기록을 실제 적용 방식과 검증 결과로 갱신한다.
- [ ] Verify: 아래 최종 명령과 브라우저 콘솔 오류 확인을 모두 통과한다.

최종 검증 명령:

- `npm run typecheck`
- `node --import tsx --test tests/customer-design-contract.test.ts tests/i18n.test.ts tests/ui-i18n-source.test.ts`
- `npm test`
- `npm run build`
- `git diff --check`

### Rollback Plan

If something fails:

1. 기존 작업 트리에 다른 변경이 많으므로 `git reset`이나 파일 전체 되돌리기를 사용하지 않는다.
2. Phase 1에서 추가한 `eatsafe-theme.css`, `eatsafe-components.css`, `EatSafePrimitives.tsx`의 import를 먼저 제거하면 기존 화면으로 즉시 복귀할 수 있다.
3. 각 Phase 전후의 대상 파일 diff를 별도로 보관하고, 실패한 단계의 작은 패치만 역으로 적용한다.
4. 기능 회귀가 발생하면 새 프리미티브 연결만 해제하고 기존 이벤트 핸들러와 상태 코드는 보존한다.
5. 화면별 교체 중에는 구형 CSS를 삭제하지 않으며, 모든 화면의 시각 검증이 끝난 뒤에만 미사용 규칙을 제거한다.

### Risks

- `CustomerApp.tsx`와 `NearbyRestaurantExplorer.tsx`가 크고 UI·상태·네트워크 동작이 한 파일에 섞여 있다. 마크업 계층만 바꾸고 상태 및 비동기 함수는 수정하지 않는다.
- `globals.css`와 새 CSS의 우선순위 충돌로 원본 스타일이 다시 덮일 수 있다. 원본 토큰/컴포넌트/앱 확장의 import 순서를 고정하고 계약 테스트로 검사한다.
- 원본 패키지에는 글꼴과 픽셀 일러스트 실파일이 없다. 제공되지 않은 자산까지 픽셀 단위로 동일하다고 주장하지 않고, CSS·레이아웃·색·타입 계층을 우선 일치시킨다.
- 5번째 설정 위치를 추가하면 번역 키와 내비게이션 계약이 바뀐다. 새 서버 상태를 만들지 않고 현재 로컬 설정 영역을 여는 UI 동작으로 제한한다.
- 현재 작업 트리는 매우 더럽다. 관련 파일의 기존 사용자 변경을 보존하고, 대상 밖 파일을 정리하거나 되돌리지 않는다.
