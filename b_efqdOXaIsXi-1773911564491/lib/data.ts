export type {
  Agent,
  FooterSettings,
  HomePageContent,
  NavigationSettings,
  PageContentMap,
  PageKey,
  PageRecord,
  Property,
  PropertyFilters,
  PropertyType,
  SiteSettings,
  TransactionType,
} from "@/lib/cms-types";

import { cleanArea } from "@/lib/area";

const DEFAULT_CURRENCY = "MAD";
const DEFAULT_CURRENCY_LOCALE = "fr-MA";

/** Singular/plural label for a count ("1 chambre", "2 chambres"). */
export function pluralize(count: number, singular: string, plural: string) {
  return count === 1 ? singular : plural;
}

export function formatPrice(
  price: number,
  priceSuffix?: string | null,
  locale?: string | null,
  currency?: string | null
) {
  const amount = Number.isFinite(price) ? price : 0;
  const safeLocale = locale && locale.trim() ? locale.trim() : DEFAULT_CURRENCY_LOCALE;
  const safeCurrency = currency && currency.trim() ? currency.trim().toUpperCase() : DEFAULT_CURRENCY;
  // "/mois" stays glued to the amount ("8 500 MAD/mois"); a word suffix such as the
  // English "per month" gets a space instead of rendering "8,500 MADper month".
  const rawSuffix = priceSuffix?.trim() ?? "";
  const suffix = /^[\p{L}\p{N}]/u.test(rawSuffix) ? ` ${rawSuffix}` : rawSuffix;

  try {
    const formatted = new Intl.NumberFormat(safeLocale, {
      style: "currency",
      currency: safeCurrency,
      maximumFractionDigits: 0,
    }).format(amount);
    return `${formatted}${suffix}`;
  } catch {
    // Invalid locale or currency code from site settings: never throw from a formatter.
    let number: string;
    try {
      number = new Intl.NumberFormat(DEFAULT_CURRENCY_LOCALE, { maximumFractionDigits: 0 }).format(amount);
    } catch {
      number = String(Math.round(amount));
    }
    return `${number} ${safeCurrency}${suffix}`.trim();
  }
}

/**
 * Surface exactly as entered (300 -> "300 m²", 120.5 -> "120,5 m²" / "120.5 m²").
 * Every surface on this site is in m²: the admin form used to default to "sqft", so
 * listings saved without touching that select were shown in "pi²" although the number
 * typed was in m². The stored unit is therefore no longer used for display.
 */
export function formatArea(area?: number | null, _areaUnit?: string | null, locale: "fr" | "en" = "fr") {
  if (area == null || !Number.isFinite(area)) return null;
  let value: string;
  try {
    value = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { maximumFractionDigits: 2 }).format(
      cleanArea(area) ?? area
    );
  } catch {
    value = String(area);
  }
  return `${value} m²`;
}

/** tel: link with only the dialable characters: "+212 6 12-34-56" -> "tel:+2126123456". */
export function telHref(phone?: string | null) {
  return `tel:${(phone ?? "").replace(/[^\d+]/g, "")}`;
}

/**
 * wa.me needs the full international number, digits only. Numbers typed in the Moroccan
 * local format ("06 03 01 40 51") used to go out as wa.me/0603014051, which opened the
 * chat on Android but not on iPhone. Accepted: "0603014051", "+212 6 03 01 40 51",
 * "00212603014051", "+212 (0)6 03 01 40 51". A number that starts with neither 0 nor 00
 * is taken as already international.
 */
export function whatsappNumber(phone?: string | null, defaultCountryCode = "212") {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0")) {
    digits = defaultCountryCode + digits.slice(1);
  }
  // "+212 (0)6..." keeps the trunk 0 after the country code, which WhatsApp rejects.
  if (digits.startsWith(`${defaultCountryCode}0`)) {
    digits = defaultCountryCode + digits.slice(defaultCountryCode.length + 1);
  }
  return digits;
}

export function buildWhatsAppLink(phone: string | null | undefined, message: string) {
  // encodeURIComponent leaves ' ( ) ! * as they are: encode them too so the whole text
  // is percent-encoded and no app can read them as part of the link.
  const encodedMessage = encodeURIComponent(message).replace(
    /['()!*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `https://wa.me/${whatsappNumber(phone)}?text=${encodedMessage}`;
}

/**
 * Guarantees a non-empty src for next/image. Empty/blank strings make next/image
 * throw "missing required src", which (without an error boundary) blanks the page.
 */
export function imageSrc(url?: string | null, fallback = "/placeholder.jpg") {
  const trimmed = typeof url === "string" ? url.trim() : "";
  return trimmed || fallback;
}

// Hosts the image optimizer may fetch from. Must stay in sync with images.remotePatterns
// in next.config.mjs: an image from any other host is served as-is, because the
// optimizer would reject it and the picture would break.
const SUPABASE_STORAGE_HOST = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname.toLowerCase();
  } catch {
    return "";
  }
})();
const OPTIMIZABLE_IMAGE_HOSTS = [/^images\.unsplash\.com$/i, /^cdn\.pixabay\.com$/i];
// Cloudflare R2 custom domain (media.mdkimmobilier.com), set from MEDIA_PUBLIC_URL at build.
const MEDIA_HOST = (process.env.NEXT_PUBLIC_MEDIA_HOST ?? "").toLowerCase();

function isSupabaseStorageHost(hostname: string) {
  const host = hostname.toLowerCase();
  return SUPABASE_STORAGE_HOST ? host === SUPABASE_STORAGE_HOST : /(^|\.)supabase\.co$/.test(host);
}

/** True when next/image can serve a resized copy of this image (cards, thumbnails...). */
export function canOptimizeImage(src: string) {
  if (/\.svg($|[?#])/i.test(src)) return false;
  if (src.startsWith("/")) return !src.startsWith("//");
  try {
    const url = new URL(src);
    if (url.protocol !== "https:") return false;
    if (MEDIA_HOST && url.hostname.toLowerCase() === MEDIA_HOST) return true;
    if (isSupabaseStorageHost(url.hostname)) return url.pathname.startsWith("/storage/v1/object/public/");
    return OPTIMIZABLE_IMAGE_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}
