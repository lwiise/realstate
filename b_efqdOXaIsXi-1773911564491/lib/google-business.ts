import type { SocialLink } from "@/lib/cms-types";

/** Public link to the agency's Google Business Profile: its Maps listing and reviews. */
export const GOOGLE_BUSINESS_PROFILE_URL = "https://share.google/3rhG7t2deCmG1CZAf";

/**
 * The agency's name and address exactly as on its Google Business Profile. Google trusts
 * a business more when the site and the profile agree, so the public site uses these,
 * not the admin's free-text "Nom du site" and "Adresse" (which held "MDK IMMOBILIER Real
 * Estate" and "Av Moulay Ismail res Acacias B   10 ème étage. Bureau 102 Tanger").
 */
export const BUSINESS_NAME = "MDK Immobilier & Conciergerie";

/** Short form, used at the end of page titles. */
export const BRAND_NAME = "MDK Immobilier";

/** The office address as on the Google Business Profile. */
export const BUSINESS_ADDRESS = {
  street: "10ème étage, Bureau 102, B, Résidence des Acacias, Avenue Moulay Ismail",
  postalCode: "90000",
  city: "Tanger",
  country: "MA",
};

export const BUSINESS_ADDRESS_TEXT = `${BUSINESS_ADDRESS.street}, ${BUSINESS_ADDRESS.city} ${BUSINESS_ADDRESS.postalCode}`;

/** The agency's social pages, as listed on its Google Business Profile. */
const BUSINESS_SOCIAL_PAGES = [
  { label: "Facebook", href: "https://www.facebook.com/MDKImmobilier" },
  { label: "Instagram", href: "https://www.instagram.com/mdk.immo/" },
];

const isWebLink = (href: string) => /^https?:\/\//i.test(href);

/**
 * Social links as the public site shows them. A real link typed in the admin wins; one
 * left as "#" (the admin's Facebook and Instagram were) gets the agency's page above;
 * links that still lead nowhere are left out.
 */
export function publicSocialLinks(links: SocialLink[]): SocialLink[] {
  const page = (label: string) =>
    BUSINESS_SOCIAL_PAGES.find((item) => item.label.toLowerCase() === label.trim().toLowerCase());
  const result = links.map((link) => (isWebLink(link.href) ? link : { ...link, href: page(link.label)?.href ?? link.href }));
  for (const item of BUSINESS_SOCIAL_PAGES) {
    if (!result.some((link) => link.label.trim().toLowerCase() === item.label.toLowerCase())) {
      result.push({ ...item, isEnabled: true });
    }
  }
  return result.filter((link) => isWebLink(link.href));
}
