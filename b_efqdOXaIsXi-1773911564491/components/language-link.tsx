"use client";

import { usePathname } from "next/navigation";
import type { Locale } from "@/lib/cms-types";
import { switchLocalePath } from "@/lib/i18n";

/**
 * Plain link to the same page in the other language. Part of the HTML (unlike the
 * navbar's dropdown), so search engines can discover the English pages and vice versa.
 */
export function LanguageLink({ locale, className }: { locale: Locale; className?: string }) {
  const pathname = usePathname();
  const target: Locale = locale === "en" ? "fr" : "en";

  return (
    <a href={switchLocalePath(pathname, "", target)} hrefLang={target} lang={target} className={className}>
      {target === "en" ? "English version" : "Version française"}
    </a>
  );
}
