import type { Metadata } from "next";
import type { Locale } from "@/lib/cms-types";
import Link from "next/link";
import { Footer } from "@/components/footer";
import { Navbar } from "@/components/navbar";
import { PropertyCard } from "@/components/property-card";
import { PropertyTypeCard } from "@/components/property-type-card";
import { getPageContent, getProperties, getPropertyCountByType, getPropertyTypes, getSiteSettings } from "@/lib/cms";
import { localizePageRecord, localizeProperties, localizePropertyTypes, localizeSiteSettings } from "@/lib/i18n-content";
import { localizePath } from "@/lib/i18n";
import { buildPageMetadata } from "@/lib/seo";
import { SiteImage } from "@/components/site-image";

export function dailyRentMetadata(locale: Locale): Promise<Metadata> {
  return buildPageMetadata("daily-rent", "/daily-rent", locale);
}

export async function DailyRentPage({ locale }: { locale: Locale }) {
  const [rawPage, rawPropertyTypes, propertyCounts, rawProperties, rawSiteSettings] = await Promise.all([
    getPageContent("daily-rent"),
    getPropertyTypes(),
    getPropertyCountByType("daily-rent"),
    getProperties({ transactionSlug: "daily-rent", limit: 6 }),
    getSiteSettings(),
  ]);
  const page = localizePageRecord(rawPage, locale);
  const propertyTypes = localizePropertyTypes(rawPropertyTypes, locale);
  const properties = localizeProperties(rawProperties, locale);
  const siteSettings = localizeSiteSettings(rawSiteSettings, locale);

  return (
    <main className="min-h-screen">
      <Navbar locale={locale} />

      <section className="relative h-[60vh] min-h-[500px] flex items-center justify-center">
        <div className="absolute inset-0">
          <SiteImage
            src={page.content.hero.backgroundImage}
            alt=""
            fill
            sizes="100vw"
            className="object-cover"
            priority
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-black/60" />
        </div>

        <div className="relative z-10 text-center px-4">
          <p className="text-gold uppercase tracking-[0.3em] text-sm mb-4">
            {page.content.hero.eyebrow}
          </p>
          <h1 className="font-serif text-4xl md:text-5xl lg:text-6xl text-white mb-6">
            {page.content.hero.title}
            <br />
            <span className="text-gold">{page.content.hero.highlight}</span>
          </h1>
          <p className="text-white/70 text-lg max-w-2xl mx-auto">
            {page.content.hero.description}
          </p>
        </div>
      </section>

      <section className="py-24 lg:py-32 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <p className="text-gold uppercase tracking-[0.2em] text-sm mb-4">
              {page.content.categorySection.eyebrow}
            </p>
            <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl text-foreground mb-4">
              {page.content.categorySection.title}
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              {page.content.categorySection.description}
            </p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6">
            {propertyTypes.map((type) => (
              <PropertyTypeCard
                key={type.id}
                propertyType={type}
                count={propertyCounts[type.slug] ?? 0}
                href={localizePath(`/properties?transaction=daily-rent&type=${type.slug}`, locale)}
                locale={locale}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="py-24 lg:py-32 bg-secondary">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div className="relative order-2 lg:order-1">
              <div className="grid grid-cols-2 gap-4">
                <div className="aspect-square relative overflow-hidden">
                  <SiteImage
                    src={page.content.services.images[0]}
                    alt={page.content.services.title}
                    fill
                    sizes="(min-width: 1024px) 280px, 45vw"
                    className="object-cover"
                  />
                </div>
                <div className="aspect-square relative overflow-hidden mt-8">
                  <SiteImage
                    src={page.content.services.images[1] ?? page.content.services.images[0]}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 280px, 45vw"
                    className="object-cover"
                  />
                </div>
              </div>
              <div className="absolute -bottom-6 -left-6 w-32 h-32 border-2 border-gold -z-10" />
            </div>

            <div className="order-1 lg:order-2">
              <p className="text-gold uppercase tracking-[0.2em] text-sm mb-4">
                {page.content.services.eyebrow}
              </p>
              <h2 className="font-serif text-3xl md:text-4xl text-foreground mb-6">
                {page.content.services.title}
              </h2>
              <p className="text-muted-foreground leading-relaxed mb-8">
                {page.content.services.description}
              </p>

              <div className="grid grid-cols-2 gap-6">
                {page.content.services.points.map((point) => (
                  <div key={point} className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-gold" />
                    <span className="text-sm">{point}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-24 lg:py-32 bg-black">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <p className="text-gold uppercase tracking-[0.2em] text-sm mb-4">
              {page.content.useCases.eyebrow}
            </p>
            <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl text-white mb-4">
              {page.content.useCases.title}
            </h2>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {page.content.useCases.items.map((item) => (
              <div key={item.title} className="relative aspect-[3/4] overflow-hidden group">
                <SiteImage src={item.image} alt={item.title} fill sizes="(min-width: 1024px) 300px, (min-width: 768px) 50vw, 100vw" className="object-cover transition-transform duration-700 group-hover:scale-110" />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent" />
                <div className="absolute bottom-6 left-6">
                  <h3 className="font-serif text-xl text-white mb-1">{item.title}</h3>
                  <p className="text-white/60 text-sm">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-24 lg:py-32 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between gap-4 mb-12">
            <div>
              <p className="text-gold uppercase tracking-[0.2em] text-sm mb-4">
                {page.content.listing.eyebrow}
              </p>
              <h2 className="font-serif text-3xl md:text-4xl text-foreground mb-4">
                {page.content.listing.title}
              </h2>
              <p className="text-muted-foreground max-w-2xl">{page.content.listing.description}</p>
            </div>
            <Link
              href={localizePath("/properties?transaction=daily-rent", locale)}
              className="hidden md:inline-flex rounded-md border border-border px-4 py-3 text-xs uppercase tracking-wide transition-colors hover:border-gold"
            >
              {locale === "en" ? "View all" : "Voir tout"}
            </Link>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {properties.map((property) => (
              <PropertyCard key={property.id} property={property} siteSettings={siteSettings} locale={locale} />
            ))}
          </div>

          {/* Phones: the "View all" button above is hidden, so offer it below the grid. */}
          <Link
            href={localizePath("/properties?transaction=daily-rent", locale)}
            className="mt-8 flex items-center justify-center rounded-md border border-border px-4 py-4 text-xs uppercase tracking-wide md:hidden"
          >
            {locale === "en" ? "View all" : "Voir tout"}
          </Link>
        </div>
      </section>

      <Footer locale={locale} />
    </main>
  );
}
