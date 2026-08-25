# JSON UI 사전과 음식 데이터 번역 경계

## Problem

브라우저 언어 선택은 한국어·영어·일본어·중국어를 지원했지만, 메인 화면과 최초 동의 일부만 컴포넌트 내부 객체로 번역됐다. 주변 추천, 알레르기 선택, 결과 상세, 현장 질문 화면에는 한국어 UI 리터럴이 남아 언어를 바꾸면 한 화면 안에서 언어가 섞였다. 동시에 음식명·식당명·직원용 한국어 질문까지 UI 사전에 넣으면 실제 데이터 출처와 표현 책임이 섞일 위험이 있었다.

## Evidence

- 변경 전 [CustomerApp](../../components/CustomerApp.tsx), [AppHeader](../../components/AppHeader.tsx), [SafetyConsentGate](../../components/SafetyConsentGate.tsx)에 서로 다른 인라인 다국어 객체가 있었다.
- 변경 전 [NearbyRestaurantExplorer](../../components/NearbyRestaurantExplorer.tsx)를 비롯한 고객 컴포넌트에는 한국어 상태·오류·버튼·접근성 문구가 남아 있었다.
- 변경 후 사전 키·보간·하드코딩 검사 8/8 통과, 앱 코드 대상 TypeScript 검사 통과, 브라우저에서 네 언어의 홈·동의와 영어 주변 추천 화면을 확인했다.

## Goal

고객용 정적 UI 문구를 한 곳에서 관리하고 네 언어의 누락을 자동 검증하되, 출처가 있는 음식 데이터와 한국 직원에게 보여 줄 문장은 별도 책임으로 유지한다.

## Requirements

- `ko`, `en`, `ja`, `zh` 사전은 같은 키와 같은 보간 변수를 가진다.
- `Profile.language`을 유일한 화면 언어 상태로 유지한다.
- 동의·홈·프로필·결과·주변 추천·현장 확인·404의 고객용 정적 문구를 연결한다.
- 음식명, 식당명, 재료명, 알레르겐명, 사용자·직원 입력값은 UI JSON에 넣지 않는다.
- 직원에게 보여 줄 한국어 질문 본문은 의도적으로 한국어를 유지한다.
- 한국 식당 운영자용 `/partner`는 이번 여행자 UI 다국어 범위에서 제외한다.

## Alternatives

1. 브라우저 자동 번역에 의존: 구현량은 적지만 안전·동의 문구의 표현과 언어 전환을 통제하기 어렵다.
2. 컴포넌트별 인라인 사전 유지: 가까운 코드에서 읽기 쉽지만 키 누락과 표현 불일치를 전체 검사하기 어렵다.
3. UI와 음식 데이터를 하나의 번역 JSON에 저장: 한 번에 보이지만 실제 데이터의 출처·검수 상태와 UI 배포 주기가 결합된다.
4. 공통 UI JSON과 데이터 번역 계층 분리: 정적 화면은 일관되게 관리하고 음식 데이터는 향후 DB/API 계약으로 독립 확장할 수 있다.

## Decision

네 번째 안을 선택했다. [한국어](../../locales/ko.json), [영어](../../locales/en.json), [일본어](../../locales/ja.json), [중국어](../../locales/zh.json) JSON을 같은 평면 키 구조로 만들었다. [번역 모듈](../../lib/i18n.ts)이 키 조회, 값 보간, 언어별 숫자·날짜·원화 서식을 제공하고 [I18nProvider](../../components/I18nProvider.tsx)는 별도 상태 없이 `Profile.language`을 하위 고객 화면에 전달한다.

고객용 표현과 위험도 라벨은 JSON으로 옮겼지만 식당·음식·알레르겐 원문과 직원용 질문은 데이터로 유지한다. 공식 K-food 번역과 실제 식당 레시피 검증 경계는 [공식 다국어 K-food 카탈로그 결정](2026-08-21-official-multilingual-kfood-catalog.md)을 따른다.

## Trade-offs

- 네 JSON을 클라이언트 번들에 함께 포함해 구조는 단순하지만 언어별 지연 로딩보다 초기 번들 크기가 커질 수 있다. 크기 영향은 측정하지 않았다.
- 알레르겐명과 식당·음식 데이터가 아직 한국어라 외국어 UI 안에 한국어 데이터가 보일 수 있다. 이는 이번 범위의 누락이 아니라 후속 DB/API 번역 범위다.
- 런타임 키 폴백은 한국어지만 키 동등성 테스트가 배포 전 누락을 먼저 막는다.
- `/partner`는 한국어 운영 화면으로 남는다.

## User Contribution

사용자는 외국인이 잠깐 사용하는 서비스이므로 휴대폰 언어를 자동 반영하고 영어·일본어·중국어를 기본 지원해야 한다고 정했다. 또한 음식 데이터 DB는 별도로 설계할 예정이므로 이번에는 UI 문구만 제대로 번역해 JSON으로 연결하라는 범위를 제시했다.

## AI Assistance

AI는 고객 화면의 한국어 리터럴과 컴포넌트 결합을 조사하고, JSON 키 구조·보간 계약·공통 Provider를 설계했다. 네 언어 문구 작성, 화면 연결, 자동 검사, 로컬 브라우저 검증과 이 기록 작성을 수행했다.

## Implementation

- [UI 번역 모듈](../../lib/i18n.ts): 사전 선택, 보간, 숫자·날짜·원화 서식.
- [Provider](../../components/I18nProvider.tsx): 고객 화면에 현재 언어와 번역 함수를 공급.
- [고객 앱](../../components/CustomerApp.tsx): 인라인 `customerCopy` 제거 및 전체 흐름 연결.
- [주변 추천](../../components/NearbyRestaurantExplorer.tsx): 검색·지도·위험도·상세 UI 연결.
- [고객 하위 컴포넌트](../../components): 동의, 알레르기 선택, 근거, 문화 가이드, 현장 질문·이력, 빠른 편집, 404 연결.
- [사전 검사](../../tests/i18n.test.ts): 언어별 키·빈 값·보간 변수 동등성.
- [리터럴 검사](../../tests/ui-i18n-source.test.ts): 고객 화면에 새 한국어 UI 리터럴이 들어오는 회귀를 차단.

## Verification

- `node --import tsx --test tests/i18n.test.ts tests/ui-i18n-source.test.ts tests/consent-storage.test.ts`: 8/8 통과.
- 임시 앱 전용 TypeScript 구성으로 `infra`를 제외한 `npx tsc --noEmit`: 통과. 임시 구성 파일은 검증 후 삭제했다.
- 로컬 브라우저: 영어 홈·최초 동의·주변 추천, 일본어 홈·동의, 중국어 홈·동의 확인.
- 문서 언어: 일본어 `ja-JP`, 중국어 `zh-CN` 확인.
- 영어 주변 추천에서 검색, 지도 범례, 데이터 모드, 추천 수·버튼·상세·원화 서식 번역 확인.
- 브라우저 콘솔 오류: 0건.
- 전체 테스트: 97개 중 95개 통과, 1개 건너뜀, 1개 실패. 실패는 `DATABASE_URL` 또는 PostgreSQL 환경변수가 없어 스캔 fixture 테스트가 DB 초기화에서 중단된 것으로 이번 UI 변경과 직접 관련이 없다.
- `next build`: 앱 컴파일은 성공했으나 동시에 변경 중인 `infra/lib/application-stack.ts`의 미정의 `applicationTable`, `efs` 때문에 전체 타입 단계는 완료되지 못했다.
- 관련 파일 대상 `git diff --check`: 통과.

## Result

언어 선택 시 홈 일부만 바뀌던 상태에서 고객 여정의 정적 UI가 같은 언어로 전환된다. UI 번역과 음식 데이터 번역의 경계가 코드와 테스트에 남아, 향후 음식 DB/API를 붙일 때 화면 사전을 다시 분해할 필요가 줄었다. 정량적인 사용자 이해도·번들 크기 개선은 측정하지 않았다.

## Failed Attempts and Changes

- 처음 전체 테스트는 PostgreSQL 설정이 없는 현재 환경에서 fixture 스캔 테스트가 실패했다. UI 관련 테스트를 별도로 실행해 변경 범위를 검증하고 전체 실패 원인을 기록했다.
- production build는 앱 컴파일 후 별도 인프라 파일 오류에서 중단됐다. 무관한 동시 변경을 덮어쓰지 않고 앱 코드만 별도 TypeScript 검사했다.
- 주변 위험 요약에서 확인할 항목 배열이 비면 영어 문장이 불완전하게 보였다. 항목이 없는 경우용 `categoryCheck` 문구를 네 사전에 추가했다.

## Remaining Risks

- 음식명·재료명·알레르겐명과 일부 도메인 생성 설명은 아직 한국어 원문이다. DB/API 번역 정책과 공식 출처 폴백을 후속으로 연결해야 한다.
- 네 언어 문구는 자동 구조 검사는 통과했지만 전문 번역가·원어민의 안전 문구 검수는 Pending이다.
- 전체 production build는 인프라 파일 오류가 해결된 뒤 다시 실행해야 한다.
- 언어별 번들 크기와 전환 성능은 Not measured다.

## Retrospective

다국어 화면에서는 번역 개수보다 책임 경계가 중요했다. 안전 고지와 조작 문구는 앱이 통제하는 JSON에 두고, 음식·식당 사실과 직원에게 보여 줄 한국어는 데이터로 남기면 번역 누락과 사실 왜곡을 각각 다른 방식으로 검증할 수 있다.
