import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

function source(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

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

test("menu analysis has its own tab while conditions and device settings share My info", () => {
  const customerApp = source("components/CustomerApp.tsx");
  assert.match(customerApp, /useState<AppStep>\("home"\)/);
  assert.match(customerApp, /step === "home"/);
  assert.match(customerApp, /step === "scan"/);
  assert.match(customerApp, /className="analysis-menu-preview"/);
  assert.match(customerApp, /className="settings-entry"/);
  assert.match(customerApp, /const cameraInput = useRef<HTMLInputElement>\(null\)/);
  assert.match(customerApp, /accept="image\/\*" capture="environment" onChange=\{onCameraFile\}/);
  assert.match(customerApp, /onScan=\{\(\) => cameraInput\.current\?\.click\(\)\}/);
  assert.doesNotMatch(customerApp, /step === "settings"/);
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
  const composition = source("app/customer-theme.css");
  assert.match(nearby, /type ListSheetSnap = "collapsed" \| "peek" \| "expanded"/);
  assert.match(nearby, /useState<ListSheetSnap>\("collapsed"\)/);
  assert.match(nearby, /data-list-sheet=\{listSheetSnap\}/);
  assert.match(nearby, /id="nearby-results-sheet"/);
  assert.match(nearby, /aria-expanded=\{listSheetSnap !== "collapsed"\}/);
  assert.match(nearby, /search\(\{ revealResults: true \}\)/);
  assert.match(nearby, /if \(options\?\.revealResults\) setListSheetSnap\("peek"\)/);
  assert.match(nearby, /onPointerMove=\{moveListSheetDrag\}/);
  assert.match(nearby, /onPointerUp=\{finishListSheetDrag\}/);
  assert.match(composition, /--nearby-sheet-height: 52px/);
  assert.match(composition, /data-list-sheet="peek"[^}]*--nearby-sheet-height: clamp\(290px, 48%, 340px\)/);
  assert.match(composition, /\.nearby-sheet-grabber/);
  assert.match(composition, /\.restaurant-bottom-sheet\.drawer \{[^}]*left: 50%; right: auto;[^}]*overflow-x: hidden;[^}]*transform: translateX\(-50%\);/);
});

test("personal allergy card lets staff select O X unknown and explicitly save without turning it into a safety verdict", () => {
  const staffCard = source("components/StaffCommunicationCard.tsx");
  const globals = source("app/globals.css");
  const korean = source("locales/ko.json");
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
  assert.match(composition, /\.location-button \{ width: 100px; min-width: 0; min-height: 46px;/);
  assert.match(composition, /\.summary strong \{[^}]*line-height: 1\.25;/);
  assert.match(composition, /\.app-shell\[data-screen="results"\] \.menu-card \{[^}]*border-radius: var\(--radius-lg\);/);
  assert.match(composition, /\.app-shell\[data-screen="results"\] \.applied-profile-summary \{[^}]*box-shadow: var\(--shadow-sm\);/);
});

test("customer scan uses a real photo and the live Bedrock route without a demo mode selector", () => {
  const customerApp = source("components/CustomerApp.tsx");
  const scanRoute = source("app/api/scan/route.ts");
  const scanEngine = source("lib/scan.ts");
  assert.doesNotMatch(customerApp, /demo-mode-switch|scan\.fixture|scan\("fixture"\)|demoMode/);
  assert.match(customerApp, /body\.append\("image", file\)/);
  assert.match(scanRoute, /analyzeMenu\(file, "live"\)/);
  assert.doesNotMatch(scanRoute, /requestedMode|"fixture"/);
  assert.match(scanEngine, /requestedMode === "fixture"/, "fixture remains available only to internal tests");
});

test("AI food copy stays general, sourced, and hidden before trustworthy enrichment", () => {
  const scanEngine = source("lib/scan.ts");
  const cultureGuide = source("components/MenuCultureGuide.tsx");
  const customerApp = source("components/CustomerApp.tsx");
  const korean = source("locales/ko.json");

  assert.match(scanEngine, /특정 매장이 실제로 쓰는 재료·조리법·맛/);
  assert.match(scanEngine, /모호하거나 충분히 아는 음식이 아니면/);
  assert.match(cultureGuide, /enrichmentStatus === "available"/);
  assert.match(cultureGuide, /enrichmentStatus === "recognition-review"/);
  assert.match(cultureGuide, /culture\.source\.ai/);
  assert.match(customerApp, /results\.description\.scope/);
  assert.match(korean, /실제 매장의 맛·제공 방식과 다를 수 있어요/);
});
