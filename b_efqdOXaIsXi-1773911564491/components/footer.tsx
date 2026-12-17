import Link from "next/link";
import { Facebook, Instagram, Linkedin, Mail, Phone, MapPin } from "lucide-react";
import { getFooterSettings, getSiteSettings } from "@/lib/cms";
import type { Locale } from "@/lib/cms-types";
import { localizeFooter, localizeSiteSettings } from "@/lib/i18n-content";
import { localizePath } from "@/lib/i18n";
import { imageSrc, telHref } from "@/lib/data";
import { GOOGLE_BUSINESS_PROFILE_URL } from "@/lib/google-business";
import { LanguageLink } from "@/components/language-link";
import { SiteImage } from "@/components/site-image";

const socialIcons = { facebook: Facebook, instagram: Instagram, linkedin: Linkedin };

export async function Footer({ locale }: { locale: Locale }) {
  const [rawFooter, rawSiteSettings] = await Promise.all([getFooterSettings(), getSiteSettings()]);
  const footer = localizeFooter(rawFooter, locale);
  const siteSettings = localizeSiteSettings(rawSiteSettings, locale);
  const labels = {
    quickLinks: locale === "en" ? "Quick links" : "Liens rapides",
    propertyTypes: locale === "en" ? "Property types" : "Types de proprietes",
    contact: "Contact",
    googleProfile: locale === "en" ? "View on Google Maps" : "Voir sur Google Maps",
  };

  return (
    <footer data-cta-section="footer" className="bg-black text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12">
          <div className="space-y-6">
            <Link href={localizePath("/", locale)} className="flex items-center bg-white p-2 rounded-[10px] overflow-hidden w-fit">
              <SiteImage
                src={imageSrc(siteSettings.logoUrl, "/logo-mdk.png")}
                alt={siteSettings.logoAlt}
                width={120}
                height={90}
                className="h-16 w-auto"
              />
            </Link>
            <p className="text-white/60 text-sm leading-relaxed">{footer.brandText}</p>
            <div className="flex gap-4">
              {footer.socialLinks
                .filter((link) => link.isEnabled)
                .map((link) => {
                  const Icon = socialIcons[link.label.trim().toLowerCase() as keyof typeof socialIcons];
                  return (
                    <a
                      key={`${link.label}-${link.href}`}
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={link.label}
                      className="w-10 h-10 border border-white/20 flex items-center justify-center hover:border-gold hover:text-gold transition-colors text-xs uppercase"
                    >
                      {Icon ? <Icon className="w-4 h-4" /> : link.label.slice(0, 2)}
                    </a>
                  );
                })}
            </div>
          </div>

          <div>
            <h2 className="text-gold font-serif text-lg mb-6">{labels.quickLinks}</h2>
            <ul className="space-y-3">
              {footer.quickLinks
                .filter((link) => link.isEnabled)
                .map((link) => (
                  <li key={`${link.label}-${link.href}`}>
                    <Link href={localizePath(link.href, locale)} className="text-white/60 hover:text-gold transition-colors text-sm">
                      {link.label}
                    </Link>
                  </li>
                ))}
            </ul>
          </div>

          <div>
            <h2 className="text-gold font-serif text-lg mb-6">{labels.propertyTypes}</h2>
            <ul className="space-y-3">
              {footer.propertyLinks
                .filter((link) => link.isEnabled)
                .map((link) => (
                  <li key={`${link.label}-${link.href}`}>
                    <Link href={localizePath(link.href, locale)} className="text-white/60 hover:text-gold transition-colors text-sm">
                      {link.label}
                    </Link>
                  </li>
                ))}
            </ul>
          </div>

          <div>
            <h2 className="text-gold font-serif text-lg mb-6">{labels.contact}</h2>
            <ul className="space-y-4">
              <li className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-gold shrink-0 mt-0.5" />
                <span className="text-white/60 text-sm">
                  {siteSettings.companyAddress}
                  <a
                    href={GOOGLE_BUSINESS_PROFILE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-cta="google_profile"
                    className="mt-1 block text-gold hover:text-white transition-colors"
                  >
                    {labels.googleProfile}
                  </a>
                </span>
              </li>
              <li className="flex items-center gap-3">
                <Phone className="w-5 h-5 text-gold shrink-0" />
                <a
                  href={telHref(siteSettings.contactPhone)}
                  className="text-white/60 hover:text-gold transition-colors text-sm"
                >
                  {siteSettings.contactPhone}
                </a>
              </li>
              <li className="flex items-center gap-3">
                <Mail className="w-5 h-5 text-gold shrink-0" />
                <a
                  href={`mailto:${siteSettings.contactEmail}`}
                  className="text-white/60 hover:text-gold transition-colors text-sm"
                >
                  {siteSettings.contactEmail}
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-white/10 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-white/40 text-sm">{siteSettings.copyrightText}</p>
          <div className="flex flex-wrap justify-center gap-6">
            <LanguageLink locale={locale} className="text-white/60 hover:text-gold transition-colors text-sm" />
            {footer.legalLinks
              .filter((link) => link.isEnabled)
              .map((link) => (
                <Link
                  key={`${link.label}-${link.href}`}
                  href={localizePath(link.href, locale)}
                  className="text-white/40 hover:text-gold transition-colors text-sm"
                >
                  {link.label}
                </Link>
              ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
