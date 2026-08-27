"use client";

import { useI18n } from "@/components/I18nProvider";
import { EatSafeIcon } from "@/components/ui/EatSafeIcons";

export type CustomerScreen = "home" | "scan" | "profile" | "results" | "nearby";

type Props = {
  screen: CustomerScreen;
  onHome(): void;
  onNearby(): void;
  onScan(): void;
  onAnalysis(): void;
  onProfile(): void;
};

export function CustomerBottomNav({ screen, onHome, onNearby, onScan, onAnalysis, onProfile }: Props) {
  const { t } = useI18n();
  return (
    <nav className="es-tabbar" aria-label={t("nav.bottom")}>
      <button className="es-tab" type="button" onClick={onHome} aria-current={screen === "home" ? "page" : undefined}>
        <span className="es-tab__icon"><EatSafeIcon name="home"/></span><span>{t("nav.home")}</span>
      </button>
      <button className="es-tab" type="button" onClick={onNearby} aria-current={screen === "nearby" ? "page" : undefined}>
        <span className="es-tab__icon"><EatSafeIcon name="nearby"/></span><span>{t("nav.nearby")}</span>
      </button>
      <button className="es-fab" type="button" onClick={onScan} aria-label={t("scan.start")}>
        <EatSafeIcon name="camera" size={27}/>
      </button>
      <button className="es-tab" type="button" onClick={onAnalysis} aria-current={screen === "scan" || screen === "results" ? "page" : undefined}>
        <span className="es-tab__icon"><EatSafeIcon name="book"/></span><span>{t("nav.analysisShort")}</span>
      </button>
      <button className="es-tab" type="button" onClick={onProfile} aria-current={screen === "profile" ? "page" : undefined}>
        <span className="es-tab__icon"><EatSafeIcon name="profile"/></span><span>{t("nav.profile")}</span>
      </button>
    </nav>
  );
}
