import type { Metadata } from "next";
import type { Locale, PageKey, Property, SiteSettings } from "@/lib/cms-types";
import { getPageContent, getSiteSettings } from "@/lib/cms";
import { hasEnglishTranslation, localizePageRecord, localizeProperty, localizeSiteSettings } from "@/lib/i18n-content";
import { localizePath } from "@/lib/i18n";
import { absoluteUrl, resolveSiteOrigin } from "@/lib/site-url";

function normalizePathname(pathname: string) {
  return pathname.startsWith("/") ? pathname : `/${pathname}`;
}

function ogLocale(locale: Locale) {
  return locale === "en" ? "en_US" : "fr_MA";
}

/** og:locale of the page and of its other-language version. */
function ogLocales(locale: Locale) {
  return { locale: ogLocale(locale), alternateLocale: [ogLocale(locale === "en" ? "fr" : "en")] };
}

/** Meta descriptions are cut by search engines around 155-160 characters. */
export function clampDescription(text: string, max = 158) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.lastIndexOf(" ", max - 1);
  return `${clean.slice(0, cut > 60 ? cut : max - 1)}…`;
}

/** canonical + hreflang links for a page given by its French path. */
export function localeAlternates(frenchPath: string, locale: Locale): NonNullable<Metadata["alternates"]> {
  const path = normalizePathname(frenchPath);
  return {
    canonical: localizePath(path, locale),
    languages: {
      fr: localizePath(path, "fr"),
      en: localizePath(path, "en"),
      "x-default": localizePath(path, "fr"),
    },
  };
}

/** Applies the "%s | Site" template unless the title already carries the brand. */
function brandedTitle(title: string, siteSettings: SiteSettings): Metadata["title"] {
  const brand = siteSettings.siteName.trim().toLowerCase();
  return brand && title.toLowerCase().includes(brand) ? { absolute: title } : title;
}

function defaultImage(siteSettings: SiteSettings, origin: string) {
  return absoluteUrl(origin, siteSettings.defaultOgImage || siteSettings.logoUrl || "/logo-mdk.png");
}

export async function buildSiteMetadata(locale: Locale): Promise<Metadata> {
  const siteSettings = localizeSiteSettings(await getSiteSettings(), locale);
  const origin = resolveSiteOrigin(siteSettings.siteUrl);
  const title = siteSettings.defaultSeoTitle || siteSettings.siteName;
  const description = siteSettings.defaultSeoDescription || siteSettings.siteDescription;
  const image = defaultImage(siteSettings, origin);

  return {
    metadataBase: new URL(origin),
    title: {
      default: title,
      template: `%s | ${siteSettings.siteName}`,
    },
    description,
    applicationName: siteSettings.siteName,
    keywords: siteSettings.siteKeywords,
    openGraph: {
      title,
      description,
      siteName: siteSettings.siteName,
      locale: ogLocale(locale),
      alternateLocale: [ogLocale(locale === "en" ? "fr" : "en")],
      type: "website",
      images: [{ url: image, alt: siteSettings.siteName }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
    // Square MDK icons (the previous apple icon was the template's "v0" logo, and the wide
    // site logo is unreadable as a favicon).
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
      ],
      apple: "/apple-icon.png",
    },
  };
}

export async function buildPageMetadata(pageKey: PageKey, pathname: string, locale: Locale): Promise<Metadata> {
  const [rawSiteSettings, rawPage] = await Promise.all([getSiteSettings(), getPageContent(pageKey)]);
  const siteSettings = localizeSiteSettings(rawSiteSettings, locale);
  const page = localizePageRecord(rawPage, locale);
  const origin = resolveSiteOrigin(siteSettings.siteUrl);
  const alternates = localeAlternates(pathname, locale);

  // Pages were seeded with the site-wide SEO title/description, which gave every page the
  // same title and description. Until a page gets its own, use its name and hero text.
  const customTitle = page.seoTitle && page.seoTitle !== siteSettings.defaultSeoTitle ? page.seoTitle : "";
  const title =
    pageKey === "home"
      ? customTitle || siteSettings.defaultSeoTitle || siteSettings.siteName
      : customTitle || page.title || siteSettings.siteName;
  const heroDescription = "hero" in page.content ? page.content.hero.description : "";
  const customDescription =
    page.seoDescription && page.seoDescription !== siteSettings.defaultSeoDescription ? page.seoDescription : "";
  const description = clampDescription(
    customDescription ||
      (pageKey !== "home" ? heroDescription : "") ||
      siteSettings.defaultSeoDescription ||
      siteSettings.siteDescription
  );
  const image = page.ogImageUrl ? absoluteUrl(origin, page.ogImageUrl) : defaultImage(siteSettings, origin);

  return {
    title: pageKey === "home" ? { absolute: title } : brandedTitle(title, siteSettings),
    description,
    alternates,
    openGraph: {
      title,
      description,
      url: alternates.canonical as string,
      siteName: siteSettings.siteName,
      ...ogLocales(locale),
      type: "website",
      images: [{ url: image, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export async function buildPropertyMetadata(
  property: Promise<Property | undefined> | Property | undefined,
  locale: Locale
): Promise<Metadata> {
  const [rawSiteSettings, rawResolvedProperty] = await Promise.all([getSiteSettings(), Promise.resolve(property)]);
  const siteSettings = localizeSiteSettings(rawSiteSettings, locale);
  const resolvedProperty = rawResolvedProperty ? localizeProperty(rawResolvedProperty, locale) : undefined;
  const origin = resolveSiteOrigin(siteSettings.siteUrl);

  if (!rawResolvedProperty || !resolvedProperty) {
    return {
      title: locale === "en" ? "Property not found" : "Bien introuvable",
      robots: { index: false, follow: true },
    };
  }

  // Canonical from the stored slug (the page also answers title-based or differently
  // cased URLs, which must not be indexed as separate pages). A listing whose English
  // text isn't translated yet points its English URL to the French one.
  const frenchPath = `/property/${encodeURIComponent(rawResolvedProperty.slug)}`;
  const translated = hasEnglishTranslation(rawResolvedProperty);
  const alternates: NonNullable<Metadata["alternates"]> = translated
    ? localeAlternates(frenchPath, locale)
    : { canonical: frenchPath, languages: { fr: frenchPath, "x-default": frenchPath } };

  const title = resolvedProperty.seoTitle || resolvedProperty.title;
  const description = clampDescription(
    resolvedProperty.seoDescription || resolvedProperty.shortDescription || siteSettings.siteDescription
  );
  const imageSource = resolvedProperty.ogImage || resolvedProperty.coverImage || resolvedProperty.images[0];
  const image = imageSource ? absoluteUrl(origin, imageSource) : defaultImage(siteSettings, origin);

  return {
    title: brandedTitle(title, siteSettings),
    description,
    alternates,
    openGraph: {
      title,
      description,
      url: alternates.canonical as string,
      siteName: siteSettings.siteName,
      ...ogLocales(locale),
      type: "website",
      images: [{ url: image, alt: resolvedProperty.title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}
