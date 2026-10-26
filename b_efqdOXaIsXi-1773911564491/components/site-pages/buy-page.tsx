import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/footer";
import { Navbar } from "@/components/navbar";
import { PropertyCard } from "@/components/property-card";
import { PropertyTypeCard } from "@/components/property-type-card";
import { getPageContent, getProperties, getPropertyCountByType, getPropertyTypes, getSiteSettings } from "@/lib/cms";
import type { Locale, PageRecord } from "@/lib/cms-types";
import { localizePageRecord, localizeProperties, localizePropertyTypes, localizeSiteSettings } from "@/lib/i18n-content";
import { localizePath } from "@/lib/i18n";
import { buildPageMetadata } from "@/lib/seo";
import { SiteImage } from "@/components/site-image";

export function buyMetadata(locale: Locale): Promise<Metadata> {
  return buildPageMetadata("buy", "/buy", locale);
}

export async function BuyPage({ locale }: { locale: Locale }) {
  const [rawPage, rawPropertyTypes, propertyCounts, rawProperties, rawSiteSettings] = await Promise.all([
    getPageContent("buy"),
    getPropertyTypes(),
    getPropertyCountByType("buy"),
    getProperties({ transactionSlug: "buy", limit: 6 }),
    getSiteSettings(),
  ]);
  const page = localizePageRecord(rawPage as PageRecord<"buy">, locale);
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
                href={localizePath(`/properties?transaction=buy&type=${type.slug}`, locale)}
                locale={locale}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="py-20 bg-black">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            {page.content.stats.map((stat) => (
              <div key={`${stat.label}-${stat.value}`}>
                <p className="font-serif text-4xl md:text-5xl text-gold mb-2">{stat.value}</p>
                <p className="text-white/60 text-sm uppercase tracking-wide">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-24 lg:py-32 bg-secondary">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div>
              <p className="text-gold uppercase tracking-[0.2em] text-sm mb-4">
                {page.content.whyBuy.eyebrow}
              </p>
              <h2 className="font-serif text-3xl md:text-4xl text-foreground mb-6">
                {page.content.whyBuy.title}
              </h2>
              <p className="text-muted-foreground leading-relaxed mb-8">
                {page.content.whyBuy.description}
              </p>

              <div className="space-y-6">
                {page.content.whyBuy.items.map((item) => (
                  <div key={`${item.number}-${item.title}`} className="flex gap-4">
                    <div className="w-12 h-12 bg-gold flex items-center justify-center shrink-0">
                      <span className="text-black font-serif text-xl">{item.number}</span>
                    </div>
                    <div>
                      <h3 className="font-medium mb-1">{item.title}</h3>
                      <p className="text-muted-foreground text-sm">{item.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="relative">
              <div className="aspect-[4/5] relative overflow-hidden">
                <SiteImage
                  src={page.content.whyBuy.image}
                  alt={page.content.whyBuy.title}
                  fill
                  sizes="(min-width: 1024px) 600px, 100vw"
                  className="object-cover"
                />
              </div>
              {/* Desktop only: on phones this offset square made the page wider than the screen. */}
              <div className="absolute -bottom-6 -right-6 hidden w-48 h-48 border-2 border-gold -z-10 lg:block" />
            </div>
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
              href={localizePath("/properties?transaction=buy", locale)}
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
            href={localizePath("/properties?transaction=buy", locale)}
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
