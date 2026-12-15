import { Analytics } from "@vercel/analytics/next";
import Script from "next/script";
import { CtaTracking } from "@/components/cta-tracking";
import { getFooterSettings, getSiteSettings } from "@/lib/cms";
import type { Locale } from "@/lib/cms-types";
import { inter, playfair } from "@/lib/fonts";
import { localizeSiteSettings } from "@/lib/i18n-content";
import { resolveSiteOrigin } from "@/lib/site-url";
import { buildOrganizationJsonLd, jsonLdScript } from "@/lib/structured-data";

const enableVercelAnalytics = process.env.VERCEL === "1";

// Google tag: Tag Manager container that sends visits to Google Analytics (G-GC6GX9QKTJ).
const GOOGLE_TAG_ID = "GTM-W6LH5CNW";

/**
 * Google's install snippet, loaded only on the real domain so local tests and Netlify
 * preview addresses don't count as visits.
 */
function googleTagScript(siteHost: string) {
  const hosts = JSON.stringify([siteHost, `www.${siteHost}`]);
  return `(function () {
  if (${hosts}.indexOf(location.hostname) === -1) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  var script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtm.js?id=${GOOGLE_TAG_ID}";
  document.head.appendChild(script);
})();`;
}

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
  const siteHost = new URL(origin).hostname.replace(/^www\./, "");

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
        <Script id="google-tag" strategy="afterInteractive">
          {googleTagScript(siteHost)}
        </Script>
        <CtaTracking />
        {enableVercelAnalytics ? <Analytics /> : null}
      </body>
    </html>
  );
}
