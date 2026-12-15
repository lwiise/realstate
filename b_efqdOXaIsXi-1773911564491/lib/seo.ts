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

/**
 * Search titles and descriptions used when a page has none of its own in the admin. The
 * stored page names ("Buy", "About"...) are admin labels, and the seeded texts lack their
 * accents, so they made poor search results.
 */
const PAGE_SEO: Record<Locale, Record<PageKey, { title: string; description: string }>> = {
  fr: {
    home: {
      title: "MDK Immobilier | Agence immobilière à Tanger",
      description:
        "Agence immobilière à Tanger : villas, appartements et bureaux à vendre, à louer ou en location journalière, avec un accompagnement sur mesure.",
    },
    buy: {
      title: "Biens à vendre à Tanger | MDK Immobilier",
      description:
        "Villas, appartements et biens d'exception à vendre à Tanger. Découvrez notre sélection et faites-vous accompagner jusqu'à la signature.",
    },
    rent: {
      title: "Biens à louer à Tanger | MDK Immobilier",
      description:
        "Villas et appartements à louer à Tanger en location longue durée. Notre équipe vous accompagne de la recherche à la remise des clés.",
    },
    "daily-rent": {
      title: "Location journalière à Tanger | MDK Immobilier",
      description:
        "Location journalière à Tanger : villas et appartements pour vos séjours, événements, réunions et tournages, réservés avec notre équipe.",
    },
    about: {
      title: "À propos | MDK Immobilier, agence à Tanger",
      description:
        "MDK Immobilier, agence immobilière à Tanger : notre approche et notre exigence pour l'achat, la location et la location journalière.",
    },
    contact: {
      title: "Contact | MDK Immobilier, agence à Tanger",
      description:
        "Contactez MDK Immobilier à Tanger pour acheter, louer ou réserver un bien. Notre équipe vous répond rapidement par téléphone ou par e-mail.",
    },
  },
  en: {
    home: {
      title: "MDK Immobilier | Real Estate Agency in Tangier",
      description:
        "Real estate agency in Tangier: villas, apartments and offices for sale, for rent or for daily rental, with tailored support from search to signing.",
    },
    buy: {
      title: "Properties for Sale in Tangier | MDK Immobilier",
      description:
        "Villas, apartments and exceptional properties for sale in Tangier. Browse our selection and get support all the way to signing.",
    },
    rent: {
      title: "Properties for Rent in Tangier | MDK Immobilier",
      description:
        "Villas and apartments for long-term rent in Tangier. Our team supports you from the search to handing over the keys.",
    },
    "daily-rent": {
      title: "Daily Rentals in Tangier | MDK Immobilier",
      description:
        "Daily rentals in Tangier: villas and apartments for stays, events, meetings and shoots, booked with our team.",
    },
    about: {
      title: "About | MDK Immobilier, Agency in Tangier",
      description:
        "MDK Immobilier, a real estate agency in Tangier: our approach and our standards for buying, renting and daily rentals.",
    },
    contact: {
      title: "Contact | MDK Immobilier, Agency in Tangier",
      description:
        "Contact MDK Immobilier in Tangier to buy, rent or book a property. Our team replies quickly by phone or email.",
    },
  },
};

/** True when a configured title is only the brand name (it then says nothing to searchers). */
function isBrandOnly(title: string, siteSettings: SiteSettings) {
  const words = (value: string) =>
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
  // Brand words, including the auto-translated "MDK real estate".
  const brand = new Set([...words(siteSettings.siteName), "mdk", "immobilier", "real", "estate"]);
  return words(title).every((word) => brand.has(word));
}

/** "<title> à Mnar, Tanger · 5 chambres · 400 m². Annonce MDK…" when a listing has no text. */
function propertyFactsDescription(property: Property, locale: Locale) {
  const place = [property.neighborhood, property.city].filter(Boolean).join(", ");
  const facts = [
    place ? `${property.title} ${locale === "en" ? "in" : "à"} ${place}` : property.title,
    property.bedrooms ? (locale === "en" ? `${property.bedrooms} bedrooms` : `${property.bedrooms} chambres`) : "",
    property.area ? `${property.area} ${property.areaUnit || "m²"}` : "",
  ].filter(Boolean);
  return `${facts.join(" · ")}. ${locale === "en" ? "Listing by MDK Immobilier, real estate agency in Tangier." : "Annonce MDK Immobilier, agence immobilière à Tanger."}`;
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
  // same title and description. A page's own SEO title/description from the admin wins;
  // otherwise the written defaults above (the stored page name is only an admin label).
  const defaults = PAGE_SEO[locale][pageKey];
  const customTitle =
    page.seoTitle && page.seoTitle !== siteSettings.defaultSeoTitle && !isBrandOnly(page.seoTitle, siteSettings)
      ? page.seoTitle
      : "";
  const siteTitle =
    pageKey === "home" && siteSettings.defaultSeoTitle && !isBrandOnly(siteSettings.defaultSeoTitle, siteSettings)
      ? siteSettings.defaultSeoTitle
      : "";
  const title = customTitle || siteTitle || defaults.title;
  const customDescription =
    page.seoDescription && page.seoDescription !== siteSettings.defaultSeoDescription ? page.seoDescription : "";
  const description = clampDescription(customDescription || defaults.description);
  const image = page.ogImageUrl ? absoluteUrl(origin, page.ogImageUrl) : defaultImage(siteSettings, origin);

  return {
    title: customTitle || siteTitle ? brandedTitle(title, siteSettings) : { absolute: title },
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
  // The listing's own words first; the agency's generic description used to stand in for
  // every listing without a short description.
  const description = clampDescription(
    resolvedProperty.seoDescription ||
      resolvedProperty.shortDescription ||
      resolvedProperty.longDescription ||
      propertyFactsDescription(resolvedProperty, locale)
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
