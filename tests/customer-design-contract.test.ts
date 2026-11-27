import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

function source(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

test("customer header uses the requested eat's ok? wordmark", () => {
  const header = source("components/AppHeader.tsx");
  assert.match(header, /<strong className="es-apptitle">eat's ok\?<\/strong>/);
  assert.doesNotMatch(header, /<strong className="es-apptitle">먹어도돼<\/strong>/);
});

test("supplied design layers load after the legacy stylesheet in a stable order", () => {
  const layout = source("app/layout.tsx");
  const globalsIndex = layout.indexOf('import "./globals.css"');
  const tokensIndex = layout.indexOf('import "./eatsafe-theme.css"');
  const componentsIndex = layout.indexOf('import "./eatsafe-components.css"');
  const themeIndex = layout.indexOf('import "./customer-theme.css"');
  assert.ok(globalsIndex >= 0, "globals.css import is required");
  assert.ok(tokensIndex > globalsIndex, "design tokens must load after globals.css");
  assert.ok(componentsIndex > tokensIndex, "design components must load after design tokens");
  assert.ok(themeIndex > componentsIndex, "app composition must load after the supplied components");
});

test("customer screens keep the warm day theme while loading remains visually separate", () => {
  const customerApp = source("components/CustomerApp.tsx");
  assert.match(customerApp, /data-theme="day"/);
  assert.match(customerApp, /data-screen=\{step\}/);
  assert.match(customerApp, /<CustomerBottomNav/);
  assert.doesNotMatch(customerApp, /analysis-status-card/);
});

test("bottom navigation keeps five positions and an accessible central scan action", () => {
  const navigation = source("components/CustomerBottomNav.tsx");
  assert.match(navigation, /aria-label=\{t\("nav\.bottom"\)\}/);
  assert.match(navigation, /aria-current=\{screen === "home" \? "page" : undefined\}/);
  assert.match(navigation, /screen === "scan" \|\| screen === "results"/);
  assert.match(navigation, /className="es-tabbar"/);
  assert.equal((navigation.match(/className="es-tab"/g) ?? []).length, 4);
  assert.match(navigation, /className="es-fab"/);
  assert.match(navigation, /onAnalysis/);
  assert.doesNotMatch(navigation, /onSettings/);
  assert.match(navigation, /aria-label=\{t\("scan\.start"\)\}/);
});

test("menu analysis has its own tab while allergy and device settings share My info", () => {
  const customerApp = source("components/CustomerApp.tsx");
  const quickEditor = source("components/ProfileQuickEditor.tsx");
  const allergenPicker = source("components/FoodAllergenPicker.tsx");
  const composition = source("app/customer-theme.css");
  assert.match(customerApp, /useState<AppStep>\("home"\)/);
  assert.match(customerApp, /step === "home"/);
  assert.match(customerApp, /step === "scan"/);
  assert.match(customerApp, /className="analysis-menu-preview"/);
  assert.match(customerApp, /className="profile-title-row"/);
  assert.match(customerApp, /className="settings-entry"/);
  assert.doesNotMatch(customerApp, /DietaryNeedsPicker|t\("profile\.diet"\)/);
  assert.doesNotMatch(quickEditor, /DietaryNeedsPicker|t\("profile\.diet"\)/);
  assert.match(customerApp, /profile\.diets\.length === 0/);
  assert.match(quickEditor, /diets: \[\]/);
  assert.doesNotMatch(allergenPicker, /className="food-group-next"/);
  assert.doesNotMatch(composition, /\.food-group-next/);
  assert.match(customerApp, /const cameraInput = useRef<HTMLInputElement>\(null\)/);
  assert.match(customerApp, /accept="image\/\*" capture="environment" onChange=\{onCameraFile\}/);
  assert.match(customerApp, /onScan=\{\(\) => cameraInput\.current\?\.click\(\)\}/);
  assert.doesNotMatch(customerApp, /step === "settings"/);
});

test("first-run consent continues to one allergy picker before home", () => {
  const customerApp = source("components/CustomerApp.tsx");
  const requirements = source("docs/requirements.md");

  assert.match(customerApp, /function agreeToSafetyNotice[\s\S]*if \(!reviewingConsent\) \{[\s\S]*setStep\("profile"\)/);
  assert.equal((customerApp.match(/<FoodAllergenPicker/g) ?? []).length, 1);
  assert.match(requirements, /동의 직후 알레르기 식품 선택 화면을 보여 주고, 저장하면 홈으로 이동한다/);
});

test("visual rules use the supplied semantic tokens and primitives inside the customer shell", () => {
  const tokens = source("app/eatsafe-theme.css");
  const components = source("app/eatsafe-components.css");
  const composition = source("app/customer-theme.css");
  const primitives = source("components/ui/EatSafePrimitives.tsx");
  assert.match(tokens, /--color-bg:/);
  assert.match(tokens, /--text-xs:\s*11px/);
  assert.match(tokens, /\.app-shell\[data-theme="night"\]/);
  assert.match(components, /\.es-card/);
  assert.match(components, /\.es-tabbar/);
  assert.match(primitives, /export function StepIndicator/);
  assert.match(primitives, /export function StatusBadge/);
  assert.match(composition, /\.analysis-status-card/);
  assert.doesNotMatch(`${tokens}\n${components}\n${composition}`, /--es-/);
  assert.doesNotMatch(`${tokens}\n${components}\n${composition}`, /\.partner-shell/);
  assert.doesNotMatch(`${tokens}\n${components}\n${composition}`, /font-size:\s*(?:6|7|8|9|10)px/);
});

test("the pixel art direction is backed by real assets and crisp UI icons", () => {
  const customerApp = source("components/CustomerApp.tsx");
  const icons = source("components/ui/EatSafeIcons.tsx");
  const foodSprites = source("components/ui/FoodPixelSprite.tsx");
  const componentCss = source("app/eatsafe-components.css");
  const composition = source("app/customer-theme.css");
  assert.ok(existsSync(join(process.cwd(), "public/pixel-tiger-guide.png")));
  assert.ok(existsSync(join(process.cwd(), "public/pixel-menu-scene.png")));
  assert.ok(existsSync(join(process.cwd(), "public/pixel-food-sprite-sheet.png")));
  assert.ok(existsSync(join(process.cwd(), "public/pixel-seoul-hero-v2.png")));
  assert.match(customerApp, /src="\/pixel-tiger-guide\.png"/);
  assert.match(customerApp, /src="\/pixel-menu-scene\.png"/);
  assert.match(customerApp, /<FoodPixelSprite food={menu}/);
  assert.match(componentCss, /pixel-food-sprite-sheet/);
  assert.match(composition, /pixel-seoul-hero-v2/);
  assert.match(foodSprites, /data-food-sprite/);
  assert.match(icons, /shapeRendering="crispEdges"/);
  assert.match(composition, /image-rendering:\s*pixelated/);
});

test("nearby results start collapsed, rise after search, and keep three accessible snap states", () => {
  const nearby = source("components/NearbyRestaurantExplorer.tsx");
  const nearbySearch = source("components/nearby/useNearbyRestaurantSearch.ts");
  const composition = source("app/customer-theme.css");
  assert.match(nearby, /type ListSheetSnap = "collapsed" \| "peek" \| "expanded"/);
  assert.match(nearby, /useState<ListSheetSnap>\("collapsed"\)/);
  assert.match(nearby, /data-list-sheet=\{listSheetSnap\}/);
  assert.match(nearby, /id="nearby-results-sheet"/);
  assert.match(nearby, /aria-expanded=\{listSheetSnap !== "collapsed"\}/);
  assert.match(nearbySearch, /search\(\{ revealResults: true \}\)/);
  assert.match(nearby, /if \(revealResults\) setListSheetSnap\("peek"\)/);
  assert.match(nearby, /onPointerMove=\{moveListSheetDrag\}/);
  assert.match(nearby, /onPointerUp=\{finishListSheetDrag\}/);
  assert.match(composition, /--nearby-sheet-height: 52px/);
  assert.match(composition, /data-list-sheet="peek"[^}]*--nearby-sheet-height: clamp\(290px, 48%, 340px\)/);
  assert.match(composition, /\.nearby-sheet-grabber/);
  assert.match(composition, /\.nearby-scroll \{[^}]*scrollbar-width: none;/);
  assert.match(composition, /\.nearby-scroll::\-webkit-scrollbar \{ width: 0; height: 0; \}/);
  assert.match(composition, /\.restaurant-bottom-sheet\.drawer \{[^}]*left: 50%; right: auto;[^}]*overflow-x: hidden;[^}]*transform: translateX\(-50%\);/);
});

test("personal allergy card lets staff select O X unknown and explicitly save without turning it into a safety verdict", () => {
  const staffCard = source("components/StaffCommunicationCard.tsx");
  const customerApp = source("components/CustomerApp.tsx");
  const nearby = source("components/NearbyRestaurantExplorer.tsx");
  const globals = source("app/globals.css");
  const korean = source("locales/ko.json");
  assert.match(staffCard, /if \(!hasSelectedAllergies\(profile\) \|\| !card\) return null/);
  assert.match(customerApp, /function openStaffCard\(menu: JudgedMenu\)/);
  assert.match(customerApp, /setNotice\(t\("staff\.selectAllergyFirst"\)\)/);
  assert.match(customerApp, /onClick=\{\(\) => openStaffCard\(menu\)\}/);
  assert.match(nearby, /hasActiveAllergies \? setPlaceCardId\(selected\.place\.id\) : onEditAllergies\(\)/);
  assert.match(korean, /"staff\.selectAllergyFirst": "직원 질문 카드를 만들려면 먼저 피해야 할 알레르기를 선택해 주세요\."/);
  assert.match(staffCard, /staff\.cardName/);
  assert.match(staffCard, /className="staff-direct-answers"/);
  assert.match(staffCard, /<strong>O<\/strong><span>\{t\("staff\.answerYesKo"\)\}<\/span>/);
  assert.match(staffCard, /<strong>X<\/strong><span>\{t\("staff\.answerNoKo"\)\}<\/span>/);
  assert.match(staffCard, /<strong>\?<\/strong><span>\{t\("staff\.answerUnsureKo"\)\}<\/span>/);
  assert.match(korean, /"staff\.answerYesKo": "예"/);
  assert.match(korean, /"staff\.answerNoKo": "아니요"/);
  assert.match(korean, /"staff\.answerUnsureKo": "모름"/);
  assert.match(staffCard, /selectDirectAnswer\(question\.id, "yes"\)/);
  assert.match(staffCard, /selectDirectAnswer\(question\.id, "no"\)/);
  assert.match(staffCard, /selectDirectAnswer\(question\.id, "unsure"\)/);
  assert.match(staffCard, /const visibleQuestions = visibleStaffQuestions\(card\?\.questions \?\? \[\], answersByQuestion\)/);
  assert.match(staffCard, /hiddenDependentIds/);
  assert.match(staffCard, /staff\.selectedAnswerKo/);
  assert.match(staffCard, /travelerAnswerLabel\(selectedAnswer\)/);
  assert.match(staffCard, /profile\.language === "ko" \? "en" : profile\.language/);
  assert.match(staffCard, /saveSelectedAnswers/);
  assert.match(staffCard, /className="staff-save-answers"/);
  assert.match(staffCard, /if \(!reporting\)/);
  assert.match(staffCard, /staff\.localOnly/);
  assert.match(staffCard, /staff\.disclaimer/);
  assert.match(globals, /button\[aria-pressed="true"\]/);
});

test("home typography has an offline-safe fallback and a compact scan action", () => {
  const tokens = source("app/eatsafe-theme.css");
  const components = source("app/eatsafe-components.css");
  const composition = source("app/customer-theme.css");
  assert.doesNotMatch(tokens, /@import\s+url/);
  assert.doesNotMatch(tokens, /GulimChe/);
  assert.doesNotMatch(tokens, /--font-(?:display|body):[^;]*monospace/);
  assert.doesNotMatch(tokens, /--font-display:[^;]*Galmuri/);
  assert.doesNotMatch(components, /-webkit-font-smoothing:\s*none/);
  assert.match(composition, /:is\(\.scan-card, \.home-start-card\) > \.es-btn \{ min-height: 44px;/);
  assert.match(composition, /\.camera-view \{[^}]*height: 156px;/);
  assert.match(composition, /\.app-shell:is\(\[data-screen="home"\], \[data-screen="scan"\]\) > \.topbar \{[^}]*position: absolute;/);
  assert.match(composition, /\.app-shell\[data-screen="home"\] main \{ padding-bottom: calc\(68px \+ env\(safe-area-inset-bottom\)\); \}/);
  assert.match(composition, /\.hero-grid\.home-screen \{ padding-top: 0; padding-bottom: 12px; \}/);
  assert.match(composition, /\.location-button \{ width: 134px; min-width: 0; min-height: 48px;/);
  assert.match(composition, /\.summary strong \{[^}]*line-height: 1\.25;/);
  assert.match(composition, /\.app-shell\[data-screen="results"\] \.menu-card \{[^}]*border-radius: var\(--radius-lg\);/);
  assert.match(composition, /\.app-shell\[data-screen="results"\] \.menu-card\.ask \{[^}]*border-left: 4px solid var\(--status-caution-fg\);/);
  assert.match(composition, /\.app-shell\[data-screen="results"\] \.menu-card\.avoid \{[^}]*border-left: 4px solid var\(--status-danger-fg\);/);
  assert.match(composition, /\.app-shell\[data-screen="results"\] \.applied-profile-summary \{[^}]*box-shadow: var\(--shadow-sm\);/);
});

test("results keep the safety warning visible and remove redundant actions", () => {
  const customerApp = source("components/CustomerApp.tsx");
  const composition = source("app/customer-theme.css");

  assert.match(customerApp, /<div className="results-head">[\s\S]*<aside className="disclaimer safety-banner">[\s\S]*<section className="applied-profile-summary"/);
  assert.match(customerApp, /className="applied-profile-title"[\s\S]*setStep\("profile"\)/);
  assert.doesNotMatch(customerApp, /speakMenuList|results\.listen|head-actions/);
  assert.doesNotMatch(customerApp, /className=\{filter === "all" \? "filter active"/);
  assert.doesNotMatch(customerApp, /explore-strip|EXPLORE MORE/);
  assert.doesNotMatch(customerApp, /className="promise"/);
  assert.match(composition, /\.disclaimer\.safety-banner \{[^}]*margin-top: var\(--space-3\);/);
});

test("menu work uses a left-to-right progress sweep without rotating or bouncing decorations", () => {
  const customerApp = source("components/CustomerApp.tsx");
  const composition = source("app/customer-theme.css");
  const korean = source("locales/ko.json");

  assert.match(customerApp, /className="loading-progress"/);
  assert.doesNotMatch(customerApp, /className="loading-dots"/);
  assert.doesNotMatch(customerApp, /className="loading-scan-line"/);
  assert.match(composition, /\.loading-progress \{[^}]*animation: none;[^}]*transform: none;/);
  assert.match(composition, /\.loading-progress i[^}]*width: 38%/);
  assert.match(composition, /\.loading-progress i[^}]*animation: loading-progress 1\.05s linear infinite/);
  assert.match(composition, /@keyframes loading-progress \{ from \{ transform: translateX\(-120%\); \} to \{ transform: translateX\(365%\); \} \}/);
  assert.doesNotMatch(composition, /@keyframes loading-progress[^}]*rotate\(/);
  assert.doesNotMatch(composition, /@keyframes loading-progress[^}]*background-position/);
  assert.match(composition, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(composition, /@keyframes loading-scan/);
  assert.doesNotMatch(composition, /@keyframes loading-dot/);
  assert.match(korean, /"common\.loading": "메뉴 정보를 차례로 정리하고 있어요"/);
});

test("bottom navigation uses a compact label that does not wrap in English", () => {
  const navigation = source("components/CustomerBottomNav.tsx");
  const components = source("app/eatsafe-components.css");
  const english = source("locales/en.json");

  assert.match(navigation, /nav\.analysisShort/);
  assert.match(english, /"nav\.analysisShort": "Analysis"/);
  assert.match(components, /\.es-tab > span:last-child[^}]*white-space: nowrap/);
});

test("nearby evidence, map pins, and restaurant cards explain one distinct idea at a time", () => {
  const nearby = source("components/NearbyRestaurantExplorer.tsx");
  const nearbyMap = source("components/nearby/RestaurantMap.tsx");
  const composition = source("app/customer-theme.css");
  const korean = source("locales/ko.json");

  assert.doesNotMatch(nearby, /<i>DB<\/i>/);
  assert.doesNotMatch(nearby, /nearby\.searchPlaceholder/);
  assert.match(nearby, /<RiskLegend\/>[\s\S]*<div className="nearby-map-frame">/);
  assert.doesNotMatch(nearby, /<div className="nearby-hero-tools">[\s\S]{0,500}<RiskLegend\/>/);
  assert.match(nearbyMap, /map\.setBounds\(bounds, 64, 76, 116, 76\)/);
  assert.match(nearby, /\{riskSummary\(risk\)\}<\/i><\/span>/);
  assert.doesNotMatch(nearby, /\{t\(riskLabelKeys\[risk\.level\]\)\}<\/i><em>/);
  assert.match(korean, /"nearby\.evidenceGuideProvided":"제공 알레르기표 · 원본 확인 전"/);
  assert.match(korean, /"nearby\.evidenceGuidePublic":"메뉴만 확인 · 성분 정보 없음"/);
  assert.match(korean, /"nearby\.pin\.checkHelp":"재료 확인 필요"/);
  assert.match(composition, /\.risk-legend \{[^}]*width: 100%;[^}]*background: transparent;[^}]*box-shadow: none;/);
  assert.match(composition, /\.restaurant-evidence-guide > div \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
});

test("customer scan uses a real photo and the live Bedrock route without a demo mode selector", () => {
  const customerApp = source("components/CustomerApp.tsx");
  const analysisHook = source("components/hooks/useCustomerMenuAnalysis.ts");
  const scanRoute = source("app/api/scan/route.ts");
  const scanEngine = source("lib/scan.ts");
  assert.doesNotMatch(customerApp, /demo-mode-switch|scan\.fixture|scan\("fixture"\)|demoMode/);
  assert.match(analysisHook, /body\.append\("image", file\)/);
  assert.match(scanRoute, /analyzeMenu\(file, "live", language\)/);
  assert.doesNotMatch(scanRoute, /requestedMode|"fixture"/);
  assert.match(scanEngine, /requestedMode === "fixture"/, "fixture remains available only to internal tests");
});

test("AI food copy stays general and all trusted menu details are prepared during scanning", () => {
  const scanEngine = [source("lib/scan.ts"), source("lib/scan/bedrock.ts")].join("\n");
  const cultureGuide = source("components/MenuCultureGuide.tsx");
  const customerApp = source("components/CustomerApp.tsx");
  const korean = source("locales/ko.json");

  assert.match(scanEngine, /특정 매장이 실제로 쓰는 재료·조리법·맛/);
  assert.match(scanEngine, /메뉴명이 모호하거나 충분히 아는 음식이 아니어도 description/);
  assert.match(scanEngine, /generatedItem\.descriptions\?\.\[language\]/);
  assert.match(scanEngine, /generateMissingKnowledge\(client, missingIdentities, preferredLanguage\)/);
  assert.doesNotMatch(scanEngine, /enrichSelectedMenus|MAX_ON_DEMAND_MENUS/);
  assert.doesNotMatch(customerApp, /menu-enrichment-panel|menu-enrich-choice|menusToCheck|\/api\/scan\/enrich/);
  assert.match(cultureGuide, /enrichmentStatus === "available"/);
  assert.match(cultureGuide, /enrichmentStatus === "recognition-review"/);
  assert.match(cultureGuide, /culture\.source\.ai/);
  assert.match(customerApp, /results\.description\.scope/);
  assert.match(korean, /실제 매장의 맛·제공 방식과 다를 수 있어요/);
});
