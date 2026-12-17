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
