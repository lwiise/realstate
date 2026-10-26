import { Analytics } from "@vercel/analytics/next";
import { getFooterSettings, getSiteSettings } from "@/lib/cms";
import type { Locale } from "@/lib/cms-types";
import { inter, playfair } from "@/lib/fonts";
import { localizeSiteSettings } from "@/lib/i18n-content";
import { resolveSiteOrigin } from "@/lib/site-url";
import { buildOrganizationJsonLd, jsonLdScript } from "@/lib/structured-data";

const enableVercelAnalytics = process.env.VERCEL === "1";

/**
 * <html>/<body> shell of the public site, shared by the French (/) and English (/en)
 * root layouts. The locale is fixed per route tree, so every public page can be
 * prerendered and served from the CDN instead of being rendered on each visit.
 */
export async function SiteDocument({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const [rawSiteSettings, footer] = await Promise.all([
    getSiteSettings(),
    getFooterSettings().catch(() => null),
  ]);
  const siteSettings = localizeSiteSettings(rawSiteSettings, locale);
  const origin = resolveSiteOrigin(siteSettings.siteUrl);

  return (
    // data-scroll-behavior: Next disables the CSS smooth scrolling during navigations, so
    // opening a listing no longer animates a long scroll up from the previous position.
    <html lang={locale} className={`${playfair.variable} ${inter.variable}`} data-scroll-behavior="smooth">
      <body className="font-sans antialiased">
        {children}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdScript(buildOrganizationJsonLd(siteSettings, footer, origin)) }}
        />
        {enableVercelAnalytics ? <Analytics /> : null}
      </body>
    </html>
  );
}
