"use client";

import { useI18n } from "@/components/I18nProvider";
import { EatSafeIcon } from "@/components/ui/EatSafeIcons";

export type CustomerScreen = "scan" | "profile" | "results" | "nearby" | "settings";

type Props = {
  screen: CustomerScreen;
  onHome(): void;
  onNearby(): void;
  onScan(): void;
  onProfile(): void;
  onSettings(): void;
};

export function CustomerBottomNav({ screen, onHome, onNearby, onScan, onProfile, onSettings }: Props) {
  const { t } = useI18n();
  return (
    <nav className="es-tabbar" aria-label={t("nav.bottom")}>
      <button className="es-tab" type="button" onClick={onHome} aria-current={screen === "scan" ? "page" : undefined}>
        <span className="es-tab__icon"><EatSafeIcon name="home"/></span><span>{t("nav.home")}</span>
      </button>
      <button className="es-tab" type="button" onClick={onNearby} aria-current={screen === "nearby" ? "page" : undefined}>
        <span className="es-tab__icon"><EatSafeIcon name="nearby"/></span><span>{t("nav.nearby")}</span>
      </button>
      <button className="es-fab" type="button" onClick={onScan} aria-label={t("scan.start")}>
        <EatSafeIcon name="camera" size={27}/>
      </button>
      <button className="es-tab" type="button" onClick={onProfile} aria-current={screen === "profile" ? "page" : undefined}>
        <span className="es-tab__icon"><EatSafeIcon name="profile"/></span><span>{t("nav.profile")}</span>
      </button>
      <button className="es-tab" type="button" onClick={onSettings} aria-current={screen === "settings" ? "page" : undefined}>
        <span className="es-tab__icon"><EatSafeIcon name="settings"/></span><span>{t("profile.deviceSettings")}</span>
      </button>
    </nav>
  );
}
