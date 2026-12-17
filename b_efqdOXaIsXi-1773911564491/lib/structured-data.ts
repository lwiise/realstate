import type { FooterSettings, Locale, Property, SiteSettings } from "@/lib/cms-types";
import { BRAND_NAME, GOOGLE_BUSINESS_PROFILE_URL } from "@/lib/google-business";
import { absoluteUrl, localizedUrl } from "@/lib/site-url";

// schema.org JSON-LD for search engines. Values come straight from the stored data
// (numbers are never reformatted), so rich results match what the admin entered.

type JsonLd = Record<string, unknown>;

/** Serializes JSON-LD for a <script> tag; escaping "<" prevents breaking out of it. */
export function jsonLdScript(data: JsonLd | JsonLd[]) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function isoDate(value?: string | null) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function organizationId(origin: string) {
  return `${origin}/#organization`;
}

function phoneNumber(value?: string | null) {
  const digits = (value ?? "").replace(/[^\d+]/g, "");
  return digits || undefined;
}

export function buildOrganizationJsonLd(
  siteSettings: SiteSettings,
  footer: FooterSettings | null,
  origin: string
): JsonLd {
  // The Google Business Profile first: it ties this site to the agency's Maps listing.
  const sameAs = [
    GOOGLE_BUSINESS_PROFILE_URL,
    ...(footer?.socialLinks ?? [])
      .filter((link) => link.isEnabled && /^https?:\/\//i.test(link.href))
      .map((link) => link.href),
  ];
  // Typed addresses can carry runs of spaces ("Acacias B   10 ème étage").
  const address = siteSettings.companyAddress?.replace(/\s+/g, " ").trim();

  return {
    "@context": "https://schema.org",
    "@type": "RealEstateAgent",
    "@id": organizationId(origin),
    name: siteSettings.siteName,
    alternateName: BRAND_NAME,
    url: `${origin}/`,
    logo: absoluteUrl(origin, siteSettings.logoUrl || "/logo-mdk.png"),
    image: absoluteUrl(origin, siteSettings.defaultOgImage || siteSettings.logoUrl || "/logo-mdk.png"),
    description: siteSettings.siteDescription || undefined,
    telephone: phoneNumber(siteSettings.contactPhone),
    email: siteSettings.contactEmail || undefined,
    address: address
      ? {
          "@type": "PostalAddress",
          streetAddress: address,
          addressLocality: /tanger|tangier/i.test(address) ? "Tanger" : undefined,
          addressCountry: "MA",
        }
      : undefined,
    currenciesAccepted: siteSettings.currencyCode || undefined,
    hasMap: GOOGLE_BUSINESS_PROFILE_URL,
    sameAs,
  };
}

/** Site name for Google's results (home page only). */
export function buildWebSiteJsonLd(siteSettings: SiteSettings, origin: string, locale: Locale): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${origin}/#website`,
    url: localizedUrl(origin, "/", locale),
    name: siteSettings.siteName,
    alternateName: BRAND_NAME,
    inLanguage: locale,
    publisher: { "@id": organizationId(origin) },
  };
}

function placeType(property: Property) {
  const value = `${property.propertyTypeSlug} ${property.propertyType}`.toLowerCase();
  if (/(terrain|parcelle|\bland\b|\blot\b)/.test(value)) return "Place";
  if (/(villa|maison|house|riad|bungalow)/.test(value)) return "SingleFamilyResidence";
  if (/(appart|apartment|studio|penthouse|duplex|flat|loft)/.test(value)) return "Apartment";
  // Offices, shops... stay an Accommodation so their surface (floorSize) is kept.
  return "Accommodation";
}

export function buildPropertyJsonLd(
  property: Property,
  options: { origin: string; locale: Locale; currencyCode: string; path: string }
): JsonLd[] {
  const { origin, locale, currencyCode, path } = options;
  const url = localizedUrl(origin, path, locale);
  const images = [property.coverImage, ...property.images]
    .filter((image): image is string => Boolean(image && image.trim()))
    .filter((image, index, all) => all.indexOf(image) === index)
    .slice(0, 20)
    .map((image) => absoluteUrl(origin, image));
  const type = placeType(property);
  const currency = currencyCode || "MAD";
  // Every surface on this site is entered in m² (see formatArea).
  const area =
    property.area != null && property.area > 0
      ? { "@type": "QuantitativeValue", value: property.area, unitCode: "MTK" }
      : undefined;

  const place: JsonLd = {
    "@type": type,
    "@id": `${url}#property`,
    name: property.title,
    image: images[0],
    address: {
      "@type": "PostalAddress",
      streetAddress: property.fullAddress || undefined,
      addressLocality: property.city || undefined,
      addressCountry: "MA",
    },
    containedInPlace: property.neighborhood
      ? { "@type": "Place", name: [property.neighborhood, property.city].filter(Boolean).join(", ") }
      : undefined,
  };
  if (type === "Place") {
    if (area) {
      place.additionalProperty = {
        "@type": "PropertyValue",
        name: locale === "en" ? "Land area" : "Surface du terrain",
        value: property.area,
        unitCode: "MTK",
      };
    }
  } else {
    place.floorSize = area;
    if (property.bedrooms != null && property.bedrooms > 0) place.numberOfBedrooms = property.bedrooms;
    if (property.bathrooms != null && property.bathrooms > 0) place.numberOfBathroomsTotal = property.bathrooms;
    if (property.features.length > 0) {
      place.amenityFeature = property.features.map((name) => ({
        "@type": "LocationFeatureSpecification",
        name,
        value: true,
      }));
    }
  }

  const unitCode = property.priceMode === "monthly" ? "MON" : property.priceMode === "daily" ? "DAY" : undefined;
  const offer: JsonLd = {
    "@type": "Offer",
    url,
    price: property.price,
    priceCurrency: currency,
    availability: property.isUnavailable ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
    businessFunction:
      property.priceMode === "sale"
        ? "http://purl.org/goodrelations/v1#Sell"
        : "http://purl.org/goodrelations/v1#LeaseOut",
    seller: { "@id": organizationId(origin) },
    priceSpecification: unitCode
      ? {
          "@type": "UnitPriceSpecification",
          price: property.price,
          priceCurrency: currency,
          unitCode,
          referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode },
        }
      : undefined,
  };

  const listing: JsonLd = {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    "@id": `${url}#listing`,
    name: property.title,
    description: property.seoDescription || property.shortDescription || undefined,
    url,
    image: images.length > 0 ? images : undefined,
    inLanguage: locale,
    datePosted: isoDate(property.publishedAt) ?? isoDate(property.createdAt),
    dateModified: isoDate(property.updatedAt),
    provider: { "@id": organizationId(origin) },
    mainEntity: place,
    offers: offer,
  };

  const breadcrumbs: JsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { name: locale === "en" ? "Home" : "Accueil", item: localizedUrl(origin, "/", locale) },
      { name: locale === "en" ? "Properties" : "Biens", item: localizedUrl(origin, "/properties", locale) },
      {
        name: property.transactionType,
        item: localizedUrl(origin, `/properties?transaction=${encodeURIComponent(property.transactionTypeSlug)}`, locale),
      },
      { name: property.title, item: url },
    ].map((crumb, index) => ({ "@type": "ListItem", position: index + 1, ...crumb })),
  };

  return [listing, breadcrumbs];
}
