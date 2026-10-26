import type { MetadataRoute } from "next";
import { getPageContent, getProperties, getPropertyTypes, getSiteSettings, getTransactionTypes } from "@/lib/cms";
import type { PageKey } from "@/lib/cms-types";
import { hasEnglishTranslation } from "@/lib/i18n-content";
import { absoluteUrl, localizedUrl, resolveSiteOrigin } from "@/lib/site-url";

export const revalidate = 3600;

// Next writes <loc>, hreflang hrefs and <image:loc> into the XML as-is: an unescaped "&"
// (filter URLs, image URLs with a query string) makes the whole sitemap invalid.
function xml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toDate(value?: string | null) {
  const date = value ? new Date(value) : undefined;
  return date && !Number.isNaN(date.getTime()) ? date : undefined;
}

const PAGES: Array<{ path: string; key?: PageKey; priority: number }> = [
  { path: "/", key: "home", priority: 1 },
  { path: "/properties", priority: 0.9 },
  { path: "/buy", key: "buy", priority: 0.8 },
  { path: "/rent", key: "rent", priority: 0.8 },
  { path: "/daily-rent", key: "daily-rent", priority: 0.8 },
  { path: "/about", key: "about", priority: 0.5 },
  { path: "/contact", key: "contact", priority: 0.5 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [siteSettings, properties, transactionTypes, propertyTypes, pages] = await Promise.all([
    getSiteSettings(),
    getProperties(),
    getTransactionTypes(),
    getPropertyTypes(),
    Promise.all(PAGES.map((page) => (page.key ? getPageContent(page.key) : Promise.resolve(null)))),
  ]);
  const origin = resolveSiteOrigin(siteSettings.siteUrl);
  const newestListing = properties
    .map((property) => toDate(property.updatedAt))
    .filter((date): date is Date => Boolean(date))
    .sort((a, b) => b.getTime() - a.getTime())[0];

  // One entry per language, each listing both versions (hreflang). withEnglish=false for
  // listings without an English translation: their /en page points to the French one.
  const entries = (
    path: string,
    options: { lastModified?: Date; priority: number; images?: string[]; withEnglish?: boolean }
  ): MetadataRoute.Sitemap => {
    const fr = xml(localizedUrl(origin, path, "fr"));
    const en = xml(localizedUrl(origin, path, "en"));
    const shared = {
      lastModified: options.lastModified,
      images: options.images?.length ? options.images.map(xml) : undefined,
    };
    if (options.withEnglish === false) {
      return [{ url: fr, priority: options.priority, ...shared }];
    }
    const alternates = { languages: { fr, en, "x-default": fr } };
    return [
      { url: fr, priority: options.priority, alternates, ...shared },
      { url: en, priority: Math.max(0.1, options.priority - 0.1), alternates, ...shared },
    ];
  };

  return [
    ...PAGES.flatMap((page, index) =>
      entries(page.path, {
        lastModified: toDate(pages[index]?.updatedAt) ?? newestListing,
        priority: page.priority,
      })
    ),
    // Category pages (only those with at least one listing).
    ...transactionTypes
      .filter((type) => properties.some((property) => property.transactionTypeSlug === type.slug))
      .flatMap((type) =>
        entries(`/properties?transaction=${encodeURIComponent(type.slug)}`, { lastModified: newestListing, priority: 0.7 })
      ),
    ...propertyTypes
      .filter((type) => properties.some((property) => property.propertyTypeSlug === type.slug))
      .flatMap((type) =>
        entries(`/properties?type=${encodeURIComponent(type.slug)}`, { lastModified: newestListing, priority: 0.7 })
      ),
    // getProperties() only returns published listings.
    ...properties.flatMap((property) => {
      const cover = property.coverImage || property.images[0];
      return entries(`/property/${encodeURIComponent(property.slug)}`, {
        lastModified: toDate(property.updatedAt),
        priority: 0.6,
        images: cover ? [absoluteUrl(origin, cover)] : undefined,
        withEnglish: hasEnglishTranslation(property),
      });
    }),
  ];
}
