import type { Metadata } from "next";
import { cache } from "react";
import type { Locale } from "@/lib/cms-types";
import Link from "next/link";
import { ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";
import { Footer } from "@/components/footer";
import { Navbar } from "@/components/navbar";
import { PropertyCard } from "@/components/property-card";
import { PropertyFilters } from "@/components/property-filters";
import {
  findPropertyType,
  findTransactionType,
  getProperties,
  getPropertyCities,
  getPropertyCountsByTransaction,
  getPropertyTypes,
  getSiteSettings,
  getTransactionTypes,
} from "@/lib/cms";
import {
  localizeProperties,
  localizePropertyType,
  localizePropertyTypes,
  localizeSiteSettings,
  localizeTransactionType,
  localizeTransactionTypes,
} from "@/lib/i18n-content";
import { localizePath } from "@/lib/i18n";
import { clampDescription, localeAlternates } from "@/lib/seo";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Listings shown per page: rendering all 100+ cards at once made a ~1.4 MB page.
const PAGE_SIZE = 24;

function toValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

/** Prices are whole MAD amounts: keep the digits only ("1 500 000" -> "1500000"). */
function toPrice(value: string | undefined) {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits || undefined;
}

function parseListingParams(params: Record<string, string | string[] | undefined>) {
  const page = Math.floor(Number(toValue(params.page)));
  return {
    transaction: toValue(params.transaction) || undefined,
    type: toValue(params.type) || undefined,
    city: toValue(params.city)?.trim() || undefined,
    keyword: toValue(params.keyword)?.trim() || undefined,
    minPrice: toPrice(toValue(params.minPrice)),
    maxPrice: toPrice(toValue(params.maxPrice)),
    featured: toValue(params.featured) === "1",
    page: Number.isFinite(page) && page > 1 ? page : 1,
  };
}

type ListingParams = ReturnType<typeof parseListingParams>;

// Shared by the page and its metadata within one request (one query instead of two).
const loadListing = cache(async (key: string) => {
  const { transaction, type, city, keyword, minPrice, maxPrice, featured } = JSON.parse(key) as ListingParams;
  const [transactionType, propertyType, knownCities] = await Promise.all([
    findTransactionType(transaction),
    findPropertyType(type),
    getPropertyCities(),
  ]);
  // Match the city case-insensitively and use its stored spelling (one canonical URL).
  const cityMatch = city
    ? knownCities.find((item) => item.localeCompare(city, "fr", { sensitivity: "base" }) === 0)
    : undefined;
  const properties = await getProperties({
    transactionSlug: transactionType?.slug,
    propertyTypeSlug: propertyType?.slug,
    city: cityMatch ?? city,
    keyword,
    minPrice: minPrice ? Number(minPrice) : undefined,
    maxPrice: maxPrice ? Number(maxPrice) : undefined,
    featuredOnly: featured,
  });
  return { transactionType, propertyType, cityMatch, properties };
});

function listingKey(listing: ListingParams) {
  return JSON.stringify({ ...listing, page: 1 });
}

/** French path of a listing page, keeping the filters (page 1 has no page param). */
function listingPath(listing: ListingParams, overrides: Partial<ListingParams> = {}) {
  const next = { ...listing, ...overrides };
  const query = new URLSearchParams();
  if (next.transaction) query.set("transaction", next.transaction);
  if (next.type) query.set("type", next.type);
  if (next.city) query.set("city", next.city);
  if (next.keyword) query.set("keyword", next.keyword);
  if (next.minPrice) query.set("minPrice", next.minPrice);
  if (next.maxPrice) query.set("maxPrice", next.maxPrice);
  if (next.featured) query.set("featured", "1");
  if (next.page > 1) query.set("page", String(next.page));
  const search = query.toString();
  return search ? `/properties?${search}` : "/properties";
}

function listingTitle(
  locale: Locale,
  transactionLabel?: string,
  propertyTypeLabel?: string,
  city?: string
) {
  const base = transactionLabel
    ? propertyTypeLabel
      ? `${propertyTypeLabel} - ${transactionLabel}`
      : `${locale === "en" ? "Properties" : "Propriétés"} - ${transactionLabel}`
    : propertyTypeLabel
      ? propertyTypeLabel
      : locale === "en" ? "All properties" : "Toutes les propriétés";
  return city ? `${base} ${locale === "en" ? "in" : "à"} ${city}` : base;
}

export async function propertiesMetadata(searchParams: SearchParams, locale: Locale): Promise<Metadata> {
  const listing = parseListingParams(await searchParams);
  const [{ transactionType: rawTransactionType, propertyType: rawPropertyType, cityMatch, properties }, rawSiteSettings] =
    await Promise.all([loadListing(listingKey(listing)), getSiteSettings()]);
  const transactionType = rawTransactionType ? localizeTransactionType(rawTransactionType, locale) : undefined;
  const propertyType = rawPropertyType ? localizePropertyType(rawPropertyType, locale) : undefined;
  const siteSettings = localizeSiteSettings(rawSiteSettings, locale);
  const title = listingTitle(locale, transactionType?.label, propertyType?.label, cityMatch);
  const pageCount = Math.max(1, Math.ceil(properties.length / PAGE_SIZE));
  const description = clampDescription(
    locale === "en"
      ? `${properties.length} ${title.toLowerCase()} on ${siteSettings.siteName}: prices, photos and details of each listing.`
      : `${properties.length} annonces : ${title.toLowerCase()} sur ${siteSettings.siteName}. Prix, photos et détails de chaque bien.`
  );

  // Keyword/price/featured searches, unknown cities and empty results are endless
  // near-duplicates: crawlable (follow) but not indexed.
  const indexable =
    !listing.keyword &&
    !listing.minPrice &&
    !listing.maxPrice &&
    !listing.featured &&
    (!listing.city || Boolean(cityMatch)) &&
    properties.length > 0 &&
    listing.page <= pageCount;
  const canonicalPath = listingPath(
    {
      transaction: transactionType?.slug,
      type: propertyType?.slug,
      city: cityMatch,
      keyword: undefined,
      minPrice: undefined,
      maxPrice: undefined,
      featured: false,
      page: listing.page,
    }
  );
  const pageSuffix = listing.page > 1 ? ` - ${locale === "en" ? "Page" : "Page"} ${listing.page}` : "";

  return {
    title: `${title}${pageSuffix}`,
    description,
    alternates: indexable ? localeAlternates(canonicalPath, locale) : undefined,
    robots: indexable ? undefined : { index: false, follow: true },
    openGraph: {
      title,
      description,
      url: localizePath(canonicalPath, locale),
      siteName: siteSettings.siteName,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export async function PropertiesPage({ searchParams, locale }: { searchParams: SearchParams; locale: Locale }) {
  const listing = parseListingParams(await searchParams);

  const [
    { transactionType: rawTransactionType, propertyType: rawPropertyType, cityMatch, properties: rawProperties },
    rawTransactionTypes,
    rawPropertyTypes,
    rawSiteSettings,
    countsByTransaction,
  ] = await Promise.all([
    loadListing(listingKey(listing)),
    getTransactionTypes(),
    getPropertyTypes(),
    getSiteSettings(),
    getPropertyCountsByTransaction(),
  ]);
  const cities = await getPropertyCities({
    transactionSlug: rawTransactionType?.slug,
    propertyTypeSlug: rawPropertyType?.slug,
  });
  const siteSettings = localizeSiteSettings(rawSiteSettings, locale);
  const transactionType = rawTransactionType ? localizeTransactionType(rawTransactionType, locale) : undefined;
  const propertyType = rawPropertyType ? localizePropertyType(rawPropertyType, locale) : undefined;
  const transactionTypes = localizeTransactionTypes(rawTransactionTypes, locale);
  const propertyTypes = localizePropertyTypes(rawPropertyTypes, locale);

  const total = rawProperties.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(listing.page, pageCount);
  const properties = localizeProperties(rawProperties.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), locale);
  const city = cityMatch ?? listing.city;

  const pageTitle = listingTitle(locale, transactionType?.label, propertyType?.label, cityMatch);
  const text = {
    home: locale === "en" ? "Home" : "Accueil",
    properties: locale === "en" ? "Properties" : "Biens",
    found: locale === "en"
      ? total === 1 ? "property found" : "properties found"
      : total === 1 ? "bien trouvé" : "biens trouvés",
    noResult: locale === "en" ? "No property found" : "Aucun bien trouvé",
    noResultBody: locale === "en"
      ? "Adjust your filters to find available listings."
      : "Modifiez vos filtres pour trouver les annonces disponibles.",
    clear: locale === "en" ? "Clear filters" : "Effacer les filtres",
    previous: locale === "en" ? "Previous page" : "Page précédente",
    next: locale === "en" ? "Next page" : "Page suivante",
    pagination: locale === "en" ? "Pages" : "Pages",
  };
  const pageHref = (target: number) => localizePath(listingPath({ ...listing, city, page: target }), locale);
  const visiblePages = Array.from({ length: pageCount }, (_, index) => index + 1).filter(
    (item) => item === 1 || item === pageCount || Math.abs(item - page) <= 1
  );

  return (
    <main className="min-h-screen pt-20">
      <Navbar locale={locale} />

      <section className="bg-black py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label={locale === "en" ? "Breadcrumb" : "Fil d'Ariane"} className="flex flex-wrap items-center gap-2 text-sm mb-6">
            <Link href={localizePath("/", locale)} className="text-white/60 hover:text-gold transition-colors">
              {text.home}
            </Link>
            <ChevronRight className="w-4 h-4 text-white/40" />
            <span className="text-gold">{text.properties}</span>
            {transactionType ? (
              <>
                <ChevronRight className="w-4 h-4 text-white/40" />
                <span className="text-white/80">{transactionType.label}</span>
              </>
            ) : null}
            {propertyType ? (
              <>
                <ChevronRight className="w-4 h-4 text-white/40" />
                <span className="text-white/80">{propertyType.label}</span>
              </>
            ) : null}
          </nav>

          <h1 className="font-serif text-3xl md:text-4xl lg:text-5xl text-white mb-4">
            {pageTitle}
          </h1>
          <p className="text-white/60">
            {total} {text.found}
            {pageCount > 1 ? ` · ${locale === "en" ? "page" : "page"} ${page}/${pageCount}` : ""}
          </p>
        </div>
      </section>

      <section className="py-8 bg-secondary border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <PropertyFilters
            transactionTypes={transactionTypes}
            propertyTypes={propertyTypes}
            cities={cities}
            countsByTransaction={countsByTransaction}
            locale={locale}
            value={{
              transaction: transactionType?.slug,
              type: propertyType?.slug,
              city,
              keyword: listing.keyword,
              minPrice: listing.minPrice,
              maxPrice: listing.maxPrice,
              featured: listing.featured,
            }}
          />
        </div>
      </section>

      <section className="py-16 lg:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {properties.length > 0 ? (
            <>
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
                {properties.map((property) => (
                  <PropertyCard key={property.id} property={property} siteSettings={siteSettings} locale={locale} />
                ))}
              </div>

              {pageCount > 1 ? (
                <nav aria-label={text.pagination} className="mt-12 flex flex-wrap items-center justify-center gap-2">
                  {page > 1 ? (
                    <Link
                      href={pageHref(page - 1)}
                      rel="prev"
                      aria-label={text.previous}
                      className="flex h-11 w-11 items-center justify-center border border-border transition-colors hover:border-gold"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Link>
                  ) : null}
                  {visiblePages.map((item, index) => (
                    <span key={item} className="flex items-center gap-2">
                      {index > 0 && item - visiblePages[index - 1] > 1 ? (
                        <span className="px-1 text-muted-foreground">…</span>
                      ) : null}
                      <Link
                        href={pageHref(item)}
                        aria-current={item === page ? "page" : undefined}
                        className={`flex h-11 min-w-11 items-center justify-center border px-3 text-sm transition-colors ${
                          item === page ? "border-black bg-black text-white" : "border-border hover:border-gold"
                        }`}
                      >
                        {item}
                      </Link>
                    </span>
                  ))}
                  {page < pageCount ? (
                    <Link
                      href={pageHref(page + 1)}
                      rel="next"
                      aria-label={text.next}
                      className="flex h-11 w-11 items-center justify-center border border-border transition-colors hover:border-gold"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                  ) : null}
                </nav>
              ) : null}
            </>
          ) : (
            <div className="text-center py-20">
              <div className="w-20 h-20 bg-secondary mx-auto flex items-center justify-center mb-6">
                <SlidersHorizontal className="w-8 h-8 text-muted-foreground" />
              </div>
              <h2 className="font-serif text-2xl text-foreground mb-2">{text.noResult}</h2>
              <p className="text-muted-foreground mb-6">
                {text.noResultBody}
              </p>
              <Link
                href={localizePath("/properties", locale)}
                className="cta-dark-button inline-flex items-center gap-2 px-6 py-3 text-sm tracking-wide uppercase"
              >
                {text.clear}
              </Link>
            </div>
          )}
        </div>
      </section>

      <Footer locale={locale} />
    </main>
  );
}
