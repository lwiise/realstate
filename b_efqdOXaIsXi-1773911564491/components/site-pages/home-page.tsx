import type { Metadata } from "next";
import type { Locale } from "@/lib/cms-types";
import Link from "next/link";
import { ArrowRight, Check, FileText, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { Footer } from "@/components/footer";
import { Navbar } from "@/components/navbar";
import { PropertyCard } from "@/components/property-card";
import { SearchBar } from "@/components/search-bar";
import { SiteContactForm } from "@/components/site-contact-form";
import { TestimonialsSection } from "@/components/testimonials-section";
import { getFeaturedProperties, getPageContent, getPropertyTypes, getSiteSettings, getTransactionTypes } from "@/lib/cms";
import { buildWhatsAppLink, telHref } from "@/lib/data";
import {
  localizePageRecord,
  localizeProperties,
  localizePropertyTypes,
  localizeSiteSettings,
  localizeTransactionTypes,
} from "@/lib/i18n-content";
import { localizePath } from "@/lib/i18n";
import { buildPageMetadata } from "@/lib/seo";
import { resolveSiteOrigin } from "@/lib/site-url";
import { buildWebSiteJsonLd, jsonLdScript } from "@/lib/structured-data";
import { SiteImage } from "@/components/site-image";

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      fill="currentColor"
      className={className}
    >
      <path d="M16.04 3.2c-7.08 0-12.84 5.75-12.84 12.83 0 2.26.59 4.47 1.72 6.42L3.1 29.08l6.79-1.78a12.76 12.76 0 0 0 6.15 1.57h.01c7.08 0 12.84-5.75 12.84-12.84 0-3.43-1.34-6.65-3.76-9.07A12.73 12.73 0 0 0 16.04 3.2Zm0 23.5h-.01c-1.94 0-3.84-.52-5.5-1.5l-.39-.23-4.03 1.06 1.08-3.93-.25-.4a10.59 10.59 0 0 1-1.62-5.66c0-5.91 4.81-10.72 10.73-10.72 2.86 0 5.55 1.12 7.57 3.14a10.64 10.64 0 0 1 3.14 7.58c0 5.91-4.82 10.66-10.72 10.66Zm5.88-8.02c-.32-.16-1.9-.94-2.2-1.05-.29-.1-.5-.16-.72.16-.21.32-.83 1.05-1.02 1.26-.19.21-.38.24-.7.08-.32-.16-1.36-.5-2.59-1.6-.96-.86-1.61-1.91-1.8-2.23-.19-.32-.02-.5.14-.66.15-.15.32-.38.49-.57.16-.19.21-.32.32-.54.11-.21.05-.4-.03-.57-.08-.16-.72-1.74-.99-2.38-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.09-1.12 2.66s1.15 3.09 1.31 3.3c.16.21 2.26 3.45 5.47 4.84.76.33 1.36.53 1.83.68.77.24 1.47.21 2.02.13.62-.09 1.9-.78 2.17-1.53.27-.75.27-1.39.19-1.53-.08-.13-.29-.21-.61-.37Z" />
    </svg>
  );
}

export function homeMetadata(locale: Locale): Promise<Metadata> {
  return buildPageMetadata("home", "/", locale);
}

export async function HomePage({ locale }: { locale: Locale }) {
  const rawHomePage = await getPageContent("home");
  const [rawSiteSettings, rawTransactionTypes, rawPropertyTypes] = await Promise.all([
    getSiteSettings(),
    getTransactionTypes(),
    getPropertyTypes(),
  ]);
  const homePage = localizePageRecord(rawHomePage, locale);
  const siteSettings = localizeSiteSettings(rawSiteSettings, locale);
  const transactionTypes = localizeTransactionTypes(rawTransactionTypes, locale);
  const propertyTypes = localizePropertyTypes(rawPropertyTypes, locale);
  const featuredProperties = localizeProperties(
    await getFeaturedProperties(homePage.content.featured.limit),
    locale
  );
  const aboutImages = homePage.content.about.images;
  const ownerWhatsappHref = buildWhatsAppLink(
    siteSettings.whatsappNumber,
    locale === "en"
      ? "Hello, I would like to rent or sell my property with MDK IMMOBILIER. Please contact me."
      : "Bonjour, je souhaite louer ou vendre mon bien avec MDK IMMOBILIER. Merci de me contacter."
  );
  const floatingWhatsappHref = buildWhatsAppLink(
    siteSettings.whatsappNumber,
    locale === "en"
      ? "Hello, I would like more information about your properties. Please contact me."
      : "Bonjour, je souhaite obtenir plus d'informations sur vos biens. Merci de me contacter."
  );
  const text = {
    whatsappAria: locale === "en" ? "Contact MDK IMMOBILIER on WhatsApp" : "Contacter MDK IMMOBILIER sur WhatsApp",
    ownerTopBar: locale === "en"
      ? "Owners? Rent and sell without wasting time."
      : "Proprietaires ? Louez et vendez sans perte de temps.",
    form: locale === "en" ? "Form" : "Formulaire",
    fillForm: locale === "en" ? "Fill out the form" : "Remplir le formulaire",
    scroll: locale === "en" ? "Scroll" : "Defiler",
    offices: locale === "en" ? "Our offices" : "Nos bureaux",
  };

  return (
    <main className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript(buildWebSiteJsonLd(siteSettings, resolveSiteOrigin(siteSettings.siteUrl), locale)),
        }}
      />
      <a
        href={floatingWhatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={text.whatsappAria}
        className="fixed bottom-5 right-5 z-[80] inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_12px_30px_rgba(0,0,0,0.28)] transition-all duration-300 hover:-translate-y-1 hover:bg-[#1ebe5d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#25D366] sm:bottom-6 sm:right-6 sm:h-16 sm:w-16"
      >
        <WhatsAppIcon className="h-8 w-8 sm:h-9 sm:w-9" />
      </a>

      <section className="premium-top-bar fixed inset-x-0 top-0 z-[60]">
        <div className="premium-top-bar-shell mx-auto flex w-full max-w-7xl flex-col items-center justify-center gap-2 px-2 py-2 sm:h-14 sm:flex-row sm:gap-3 sm:px-6 sm:py-0 md:h-16 md:gap-5 lg:px-8">
          <p className="whitespace-nowrap text-center text-[9px] font-semibold uppercase leading-none tracking-[0.015em] text-white [text-shadow:0_0_18px_rgba(212,175,55,0.18)] min-[360px]:text-[10px] sm:text-[13px] md:text-base lg:text-[1.15rem] xl:text-[1.3rem]">
            {text.ownerTopBar}
          </p>

          <div className="flex w-full items-center justify-center gap-2 sm:w-auto">
            <Link
              href={localizePath("/contact", locale)}
              className="premium-top-bar-button inline-flex h-8 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-[10px] font-semibold text-black sm:h-9 sm:flex-none sm:gap-2 sm:px-3.5 sm:text-xs md:h-10 md:px-5 md:text-sm"
            >
              <FileText className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span className="truncate sm:hidden">{text.form}</span>
              <span className="hidden sm:inline">{text.fillForm}</span>
            </Link>
            <a
              href={ownerWhatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="premium-top-bar-button premium-top-bar-button-alt inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-[10px] font-semibold text-black sm:h-9 sm:gap-2 sm:px-3.5 sm:text-xs md:h-10 md:px-4 md:text-sm"
            >
              <MessageCircle className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              WhatsApp
            </a>
          </div>
        </div>
      </section>

      <Navbar locale={locale} topOffsetClassName="top-16 sm:top-14 md:top-16" />

      <section className="relative flex min-h-screen items-center justify-center pt-40 sm:pt-36 md:h-screen md:min-h-[700px] md:pt-36">
        <div className="absolute inset-0">
          <SiteImage
            src={homePage.content.hero.backgroundImage}
            alt=""
            fill
            sizes="100vw"
            className="object-cover"
            priority
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-black/50" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
          <div className="mb-12 text-center">
            <p className="text-gold uppercase tracking-[0.3em] text-sm mb-4">
              {homePage.content.hero.eyebrow}
            </p>
            <h1 className="font-serif text-4xl md:text-6xl lg:text-7xl text-white mb-6 text-balance">
              {homePage.content.hero.title}
              <br />
              <span className="text-gold">{homePage.content.hero.highlight}</span>
            </h1>
            <p className="text-white/70 text-lg md:text-xl max-w-2xl mx-auto">
              {homePage.content.hero.description}
            </p>
          </div>

          <div className="mx-auto max-w-4xl pb-10 sm:pb-0">
            <SearchBar transactionTypes={transactionTypes} propertyTypes={propertyTypes} locale={locale} />
          </div>
        </div>

        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
          <span className="text-white/50 text-xs uppercase tracking-widest">{text.scroll}</span>
          <div className="w-px h-12 bg-gradient-to-b from-white/50 to-transparent" />
        </div>
      </section>

      <section id="about" className="scroll-mt-36 bg-white py-24 lg:py-32 md:scroll-mt-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div className="relative">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-4">
                  <div className="aspect-[3/4] relative overflow-hidden">
                    <SiteImage src={aboutImages[0]} alt={homePage.content.about.title} fill sizes="(min-width: 1024px) 280px, 45vw" className="object-cover" />
                  </div>
                  <div className="aspect-square relative overflow-hidden">
                    <SiteImage src={aboutImages[1] ?? aboutImages[0]} alt="" fill sizes="(min-width: 1024px) 280px, 45vw" className="object-cover" />
                  </div>
                </div>
                <div className="space-y-4 pt-8">
                  <div className="aspect-[3/4] relative overflow-hidden">
                    <SiteImage src={aboutImages[2] ?? aboutImages[0]} alt="" fill sizes="(min-width: 1024px) 280px, 45vw" className="object-cover" />
                  </div>
                </div>
              </div>
              <div className="absolute -bottom-6 -left-6 w-32 h-32 border-2 border-gold -z-10" />
            </div>

            <div>
              <p className="text-gold uppercase tracking-[0.2em] text-sm mb-4">
                {homePage.content.about.eyebrow}
              </p>
              <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl text-foreground mb-6">
                {homePage.content.about.title}
              </h2>
              <p className="text-muted-foreground leading-relaxed mb-6">
                {homePage.content.about.descriptionPrimary}
              </p>
              <p className="text-muted-foreground leading-relaxed mb-8">
                {homePage.content.about.descriptionSecondary}
              </p>

              <div className="grid grid-cols-2 gap-6 mb-8">
                {homePage.content.about.features.map((feature) => (
                  <div key={feature} className="flex items-start gap-3">
                    <div className="w-6 h-6 bg-gold flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="w-4 h-4 text-black" />
                    </div>
                    <span className="text-sm">{feature}</span>
                  </div>
                ))}
              </div>

              <Link
                href={localizePath(homePage.content.about.ctaHref, locale)}
                className="inline-flex items-center gap-2 text-gold hover:gap-4 transition-all duration-300 font-medium"
              >
                {homePage.content.about.ctaLabel}
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="py-24 lg:py-32 bg-secondary">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <p className="text-gold uppercase tracking-[0.2em] text-sm mb-4">
              {homePage.content.featured.eyebrow}
            </p>
            <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl text-foreground">
              {homePage.content.featured.title}
            </h2>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {featuredProperties.map((property) => (
              <PropertyCard key={property.id} property={property} siteSettings={siteSettings} locale={locale} />
            ))}
          </div>

          <div className="text-center mt-12">
            <Link
              href={localizePath(homePage.content.featured.ctaHref, locale)}
              className="cta-dark-button inline-flex items-center gap-3 px-8 py-4 font-medium text-sm tracking-wide uppercase"
            >
              {homePage.content.featured.ctaLabel}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      <TestimonialsSection content={homePage.content.testimonials} locale={locale} />

      <section className="relative py-24 lg:py-32 overflow-hidden">
        <div className="absolute inset-0 bg-black">
          <SiteImage
            src={homePage.content.cta.backgroundImage}
            alt=""
            fill
            sizes="100vw"
            className="object-cover opacity-30"
          />
        </div>

        <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <p className="text-gold uppercase tracking-[0.2em] text-sm mb-4">
            {homePage.content.cta.eyebrow}
          </p>
          <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl text-white mb-6">
            {homePage.content.cta.title}
          </h2>
          <p className="text-white/70 text-lg mb-10 max-w-2xl mx-auto">
            {homePage.content.cta.description}
          </p>

          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href={localizePath(homePage.content.cta.primaryHref, locale)}
              className="inline-flex items-center justify-center gap-2 bg-gold text-black px-8 py-4 font-medium text-sm tracking-wide uppercase hover:bg-white transition-colors"
            >
              {homePage.content.cta.primaryLabel}
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href={localizePath(homePage.content.cta.secondaryHref, locale)}
              className="inline-flex items-center justify-center gap-2 border border-white text-white px-8 py-4 font-medium text-sm tracking-wide uppercase hover:bg-white hover:text-black transition-colors"
            >
              {homePage.content.cta.secondaryLabel}
            </Link>
          </div>
        </div>
      </section>

      <section id="contact" className="scroll-mt-36 bg-white py-24 lg:py-32 md:scroll-mt-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-16">
            <div>
              <p className="text-gold uppercase tracking-[0.2em] text-sm mb-4">
                {homePage.content.contact.eyebrow}
              </p>
              <h2 className="font-serif text-3xl md:text-4xl text-foreground mb-8">
                {homePage.content.contact.title}
              </h2>

              <SiteContactForm sourcePage="home" submitLabel={homePage.content.contact.formTitle} locale={locale} />
            </div>

            <div className="lg:pl-16">
              <div className="bg-black text-white p-8 md:p-12 h-full">
                <h3 className="font-serif text-2xl text-gold mb-8">{text.offices}</h3>

                <div className="space-y-8">
                  {homePage.content.contact.offices.map((office) => (
                    <div key={office.name} className="flex gap-4">
                      <MapPin className="w-5 h-5 text-gold shrink-0 mt-1" />
                      <div>
                        <h4 className="font-medium mb-1">{office.name}</h4>
                        <p className="text-white/60 text-sm">
                          {office.lines.map((line) => (
                            <span key={line}>
                              {line}
                              <br />
                            </span>
                          ))}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-12 pt-8 border-t border-white/10 space-y-4">
                  <div className="flex items-center gap-3">
                    <Phone className="w-5 h-5 text-gold" />
                    <a href={telHref(siteSettings.contactPhone)} className="hover:text-gold transition-colors">
                      {siteSettings.contactPhone}
                    </a>
                  </div>
                  <div className="flex items-center gap-3">
                    <Mail className="w-5 h-5 text-gold" />
                    <a href={`mailto:${siteSettings.contactEmail}`} className="hover:text-gold transition-colors">
                      {siteSettings.contactEmail}
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Footer locale={locale} />
    </main>
  );
}
