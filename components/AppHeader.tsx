import Link from "next/link";
import { APP_LANGUAGES } from "@/lib/app-language";
import { translate } from "@/lib/i18n";
import type { AppLanguage } from "@/lib/types";
import { EatSafeIcon } from "@/components/ui/EatSafeIcons";

type Props = {
  partner?: boolean;
  language?: AppLanguage;
  onLanguageChange?: (language: AppLanguage) => void;
};

export function AppHeader({ partner = false, language, onLanguageChange }: Props) {
  const activeLanguage = language ?? "ko";
  return (
    <header className="topbar">
      <Link className="brand" href="/" aria-label={translate(activeLanguage, "header.brandHome")}>
        <img src="/logo-mark.svg" alt="" width="40" height="40" data-pixel />
        <span><strong className="es-apptitle">eat's ok?</strong><small className="es-apptitle__en">EatSafe Korea</small></span>
      </Link>
      <nav aria-label={translate(activeLanguage, "header.mainMenu")}>
        {language && onLanguageChange && <label className="language-control"><EatSafeIcon name="language" size={16}/><select className="language-select" aria-label="Language" value={language} onChange={(event) => onLanguageChange(event.target.value as AppLanguage)}>{APP_LANGUAGES.map((option) => <option value={option.id} key={option.id}>{option.shortLabel}</option>)}</select></label>}
        {partner && <Link className="nav-link" href="/">{translate(activeLanguage, "header.customerView")}</Link>}
      </nav>
    </header>
  );
}
