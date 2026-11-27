## Refactor Plan: `design` 브랜치 UI/UX를 현재 `seopyi` 구조에 통합

### Current State

현재 `seopyi`는 `9127979` 이후 핵심 판정, 스캔, PostgreSQL 저장소, 주변 식당 UI 경계를 리팩터링하고 AWS 재배포까지 검증한 상태다. 원격 `design` 브랜치는 같은 `9127979`에서 갈라져 판정 도장, 전체 메뉴 목록, 접힌 근거 서랍, 결과 필터, 다국어 표시와 브랜드 개편을 구현했다.

두 브랜치는 11개 UI·표시 파일을 함께 수정했으며, 현재 작업 트리에는 아직 커밋되지 않은 알레르기 전용 프로필 변경이 있다. `CustomerApp.tsx`, `ProfileQuickEditor.tsx`, `profile-storage.ts`, 관련 테스트에서 식이 조건 UI와 복원을 제거하고 있으므로 디자인 브랜치를 그대로 병합하면 이 방향을 되돌릴 위험이 있다. 사용자 소유 DOCX, `next-env.d.ts`, `output/`도 작업 트리에 남아 있다.

### Target State

현재 `seopyi`의 판정·스캔·DB·주변 식당 모듈 경계와 알레르기 전용 프로필 계약을 유지하면서 `design` 브랜치의 검증 가능한 UI/UX 개선만 이식한다. 서비스 표기는 외부 노출 위치에서 `Eat's OK?`로 통일하고 내부 저장 키, `es-*` 클래스, `EatSafe*` 코드 식별자와 AWS 리소스 이름은 유지한다.

`design`의 개발용 `/api/dev-mock/**`와 rewrite는 가져오지 않는다. 현재 프로젝트는 실제 고객 경로와 `/api/scan`을 live-only로 유지하기로 결정했으며 fixture는 테스트 내부에 격리한다.

### Affected Files

| File | Change Type | Dependencies |
|------|-------------|--------------|
| `components/ui/EatSafePrimitives.tsx` | modify | 판정 도장·Disclosure 공통 표현; CustomerApp과 근거 패널보다 먼저 |
| `lib/menu-verdict-display.ts` | modify | 언어별 데이터 표기와 판정 이유; locale 키와 결과 카드가 의존 |
| `lib/personal-allergen-summary.ts` | modify | 개인 알레르기 요약 다국어화; 현재 미커밋 알레르기 전용 계약 유지 |
| `lib/profile-condition-summary.ts` | modify | 적용 조건 요약; 식이 조건을 다시 노출하지 않도록 조정 |
| `locales/ko.json`, `locales/en.json`, `locales/ja.json`, `locales/zh.json` | modify | 새 판정·근거·메뉴 UI 키; 정적 UI 문구의 JSON 경계 |
| `app/eatsafe-theme.css`, `app/eatsafe-components.css`, `app/customer-theme.css` | modify | 판정 색·도형·서랍·목록·필터 스타일; 기존 Day/Night 토큰 보존 |
| `components/CustomerApp.tsx` | modify | 전체 메뉴 목록, 결과 필터, 홈·로딩 재배치; 현재 알레르기 전용 미커밋 변경과 직접 충돌 |
| `components/AllergenEvidencePanel.tsx` | modify | 근거 서랍과 언어별 출처 표시 |
| `components/FoodAllergenPicker.tsx` | modify | 현재 조건 요약과 선택 UX |
| `components/NearbyRestaurantExplorer.tsx` | modify | 사용자 문구·메뉴 표기만 이식; 추출된 지도/검색/상세 모듈 경계 유지 |
| `components/StaffCommunicationCard.tsx` | modify | 앱 언어 번역면과 한국어 직원용 면의 노출 순서 |
| `components/AppHeader.tsx`, `app/layout.tsx`, `app/partner/page.tsx`, `components/PartnerPortal.tsx`, `public/logo-mark.svg`, `public/manifest.webmanifest`, `README.md` | modify | 외부 브랜드 표기를 `Eat's OK?`로 통일; 내부 식별자 제외 |
| `tests/customer-design-contract.test.ts` | modify | 전체 목록·Disclosure·판정 도장·알레르기 전용 계약을 동시에 고정 |
| `tests/i18n.test.ts`, `tests/ui-i18n-source.test.ts`, `tests/personal-allergen-summary.test.ts`, `tests/profile-storage.test.ts` | modify | 다국어와 현재 미커밋 프로필 계약 회귀 검증 |
| `docs/decision_log/*`, `docs/decision_log/README.md` | create/modify | 통합 후 실제 검증 결과와 제외한 dev mock 결정을 기록 |

제외 대상: `app/api/dev-mock/**`, `next.config.ts`의 `DESIGN_PREVIEW` rewrite, `디자인개선/` 프롬프트 원본, 기존 발표 문서의 단순 브랜드 치환 커밋.

### Execution Plan

#### Phase 0: 작업분 보호와 통합 기준 확정

- [ ] Step 0.1: 현재 진행 중인 알레르기 전용 프로필 변경이 완료되어 커밋됐는지 확인한다. 사용자 소유 DOCX, `next-env.d.ts`, `output/`은 스테이징·수정하지 않는다.
- [ ] Step 0.2: 최신 `seopyi`에서 `codex/design-integration` 브랜치를 만들고 원격 `design` 커밋 6개와 공통 기준 `9127979`를 기록한다.
- [ ] Step 0.3: `design` 전체 merge/cherry-pick 대신 커밋별 패치를 참고해 현재 모듈 경계 위에 수동 이식한다.
- [ ] Verify: `git status --short`, `git diff --name-status seopyi...HEAD`로 통합 작업과 기존 사용자 변경이 구분되는지 확인한다.

#### Phase 1: 표시 계약과 다국어 기반

- [ ] Step 1.1: `menu-verdict-display.ts`에 데이터 라벨, 메뉴명, 근거 출처 표시 함수를 이식하되 판정 계산은 변경하지 않는다.
- [ ] Step 1.2: 개인 알레르기 요약과 적용 조건 요약을 4개 언어로 표시한다. 삭제 중인 식이 조건 UI·저장 복원은 다시 추가하지 않는다.
- [ ] Step 1.3: 4개 locale에 필요한 키를 추가하고 한국어 고정 문구를 제거한다.
- [ ] Verify: `npm run typecheck`와 i18n·개인 알레르기·프로필 저장 표적 테스트를 실행한다.

#### Phase 2: 공통 UI와 시각 체계

- [ ] Step 2.1: `VerdictStamp`와 `Disclosure`를 공통 primitive로 추가한다.
- [ ] Step 2.2: 판정별 색·도형·왼쪽 띠, 접힌 서랍, 44px 터치 영역, reduced-motion 규칙을 기존 Day/Night 테마에 합친다.
- [ ] Step 2.3: 외부 워드마크를 `Eat's OK?`로 바꾸되 저장 키·CSS 클래스·코드 타입·AWS 이름은 유지한다.
- [ ] Verify: 디자인 계약 테스트와 타입 검사를 실행하고 360px/390px 낮·밤 화면을 확인한다.

#### Phase 3: 고객 흐름과 결과 화면

- [ ] Step 3.1: 홈에 현재 알레르기 조건을 우선 노출하고 단계 설명을 로딩 화면으로 이동한다.
- [ ] Step 3.2: 메뉴 분석 탭과 결과 화면이 같은 메뉴 카드 렌더러를 사용하도록 합치고 `slice(0, 3)`을 제거한다.
- [ ] Step 3.3: 판정·이유·직원 확인 CTA는 기본 노출하고 재료·근거·가격·검증 이력만 Disclosure에 넣는다.
- [ ] Step 3.4: 결과 개수판을 `전체/안심/확인 필요/피하기` 필터로 사용하고 저장 배열은 변경하지 않는 복사 정렬을 적용한다.
- [ ] Step 3.5: 주변 식당과 직원 카드에는 표시·다국어 개선만 적용하고 현재 지도/검색 hooks와 서버 계약은 유지한다.
- [ ] Verify: CustomerApp·주변 추천·직원 질문 표적 테스트, 타입 검사, 결과 0건/다수 메뉴/확인 필요/피하기 시나리오를 확인한다.

#### Phase 4: 전체 검증과 기록

- [ ] Step 4.1: `npm run check`와 `npm run build`를 실행한다.
- [ ] Step 4.2: 프로덕션 코드에 `/api/dev-mock`, `DESIGN_PREVIEW`, fixture 우회가 추가되지 않았는지 검색한다.
- [ ] Step 4.3: 현재 핵심 판정·스캔·DB 파일이 디자인 이식으로 변경되지 않았는지 diff를 감사한다.
- [ ] Step 4.4: 로컬 화면에서 홈 → 프로필 → 스캔 → 전체 결과 → 근거 서랍 → 직원 질문 흐름과 네 언어를 확인한다.
- [ ] Step 4.5: 실제 통합·충돌 해결·검증 결과를 Decision Log에 기록하고 계획 체크박스를 갱신한다.

### Rollback Plan

If something fails:

1. `codex/design-integration` 브랜치에서 단계별 통합 커밋을 되돌리고 `seopyi`와 사용자 미커밋 파일은 그대로 보존한다.
2. 표시 계약 문제가 생기면 CustomerApp 마크업보다 `VerdictStamp`, Disclosure, locale 키부터 단계별로 제거한다.
3. 메뉴 판정·스캔·DB 회귀가 발견되면 UI 이식을 중단하고 해당 핵심 파일의 diff가 0이 되도록 복구한다.
4. 시각 회귀만 있으면 데이터·판정 코드는 유지하고 새 CSS와 표시 컴포넌트만 되돌린다.

### Risks

- 현재 작업 트리에서 알레르기 전용 프로필 변경이 진행 중이다. 완료 전에 브랜치를 바꾸거나 cherry-pick하면 변경이 섞이므로 먼저 안정된 기준 커밋이 필요하다.
- `design`은 식이 조건을 표시하는 이전 계약을 전제로 한다. 현재 방향에 맞게 관련 행과 locale 키를 선택적으로 이식해야 한다.
- `CustomerApp.tsx`, locale, CSS, 디자인 계약 테스트는 양쪽에서 수정돼 자동 병합 결과를 신뢰할 수 없다.
- `design`의 dev mock은 개발 전용이어도 live-only 결정과 혼동을 만든다. 이번 통합에서는 제외한다.
- `design`에서 기록한 테스트 통과는 현재 `seopyi` 기준 검증이 아니다. 통합 후 전체 검사와 빌드를 다시 실행해야 한다.
- `Eat's OK?`의 물음표는 브랜드 문구에는 사용하되 Windows 파일명, URL, 코드 식별자에는 사용할 수 없거나 부적절할 수 있다.
