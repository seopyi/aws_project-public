import assert from "node:assert/strict";
import test from "node:test";
import { CONSENT_VERSION, readConsent, readConsentPreferences, serializeConsent } from "@/lib/consent-storage";
import { UI_DICTIONARIES } from "@/lib/i18n";

test("동의 기록이 없으면 고지를 다시 보여준다", () => {
  assert.equal(readConsent(null), "pending");
  assert.equal(readConsent(""), "pending");
  assert.equal(readConsent("{not-json"), "pending");
  assert.equal(readConsent(JSON.stringify({ agreedAt: Date.UTC(2026, 7, 19) })), "pending");
});

test("현재 버전의 동의 기록만 인정한다", () => {
  const now = Date.UTC(2026, 7, 19, 0, 0, 0);
  assert.equal(CONSENT_VERSION, 6);
  assert.equal(readConsent(serializeConsent({ locationSharing: false }, now)), "agreed");
  assert.equal(readConsent(JSON.stringify({ version: CONSENT_VERSION - 1, agreedAt: now, profileProcessing: true, locationSharing: false })), "pending");
  assert.equal(readConsent(JSON.stringify({ version: CONSENT_VERSION + 1, agreedAt: now })), "pending");
  assert.equal(readConsent(JSON.stringify({ version: CONSENT_VERSION, agreedAt: "어제" })), "pending");
});

test("고지 문안은 안전 보증 부인·직원 확인·최소 전송을 모두 담는다", () => {
  const body = Object.entries(UI_DICTIONARIES.ko).filter(([key]) => key.startsWith("consent.")).map(([, value]) => value).join(" ");
  assert.ok(body.includes("보증하지 않"));
  assert.ok(body.includes("직원"));
  assert.ok(body.includes("우리 서버"));
  assert.ok(body.includes("좌표와 사진은 저장하지 않"));
  assert.ok(Object.keys(UI_DICTIONARIES.ko).filter((key) => key.startsWith("consent.")).length >= 3);
});

test("위치 선택 동의는 필수 서비스 동의와 분리해 기록한다", () => {
  const withoutLocation = serializeConsent({ locationSharing: false }, 1);
  const withLocation = serializeConsent({ locationSharing: true }, 2);
  assert.deepEqual(readConsentPreferences(withoutLocation), { locationSharing: false });
  assert.deepEqual(readConsentPreferences(withLocation), { locationSharing: true });
});
