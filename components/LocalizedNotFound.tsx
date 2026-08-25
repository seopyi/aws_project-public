"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { detectPreferredLanguage } from "@/lib/app-language";
import { translate } from "@/lib/i18n";
import type { AppLanguage } from "@/lib/types";

export function LocalizedNotFound() {
  const [language, setLanguage] = useState<AppLanguage>("ko");

  useEffect(() => {
    setLanguage(detectPreferredLanguage(navigator.languages?.length ? navigator.languages : [navigator.language]));
  }, []);

  return <main className="not-found">
    <span>🍽️</span>
    <h1>{translate(language, "notFound.title")}</h1>
    <p>{translate(language, "notFound.body")}</p>
    <Link className="button primary" href="/">{translate(language, "notFound.home")}</Link>
  </main>;
}
