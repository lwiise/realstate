import { getNavigationSettings } from "@/lib/cms";
import type { Locale } from "@/lib/cms-types";
import { NavbarClient } from "@/components/navbar-client";
import { localizeNavigation } from "@/lib/i18n-content";

interface NavbarProps {
  locale: Locale;
  topOffsetClassName?: string;
}

export async function Navbar({ locale, topOffsetClassName }: NavbarProps) {
  const navigation = localizeNavigation(await getNavigationSettings(), locale);

  return (
    <NavbarClient
      navigation={navigation}
      locale={locale}
      topOffsetClassName={topOffsetClassName}
    />
  );
}
