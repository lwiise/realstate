import type { Locale } from "@/lib/cms-types";
import { localizePath } from "@/lib/i18n";

const PRODUCTION_FALLBACK_ORIGIN = "https://mdkimmobilier.com";

const LOCAL_HOSTNAME = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i;

// Netlify's own addresses (simooooo.netlify.app, deploy previews). Used as the canonical
// origin, they made Google list the Netlify address instead of the company domain.
const NETLIFY_HOSTNAME = /(^|\.)netlify\.app$/i;

/** Hosts that must never be used as the public site's address. */
function isIgnoredHostname(hostname: string) {
  return LOCAL_HOSTNAME.test(hostname) || NETLIFY_HOSTNAME.test(hostname);
}

function parseSiteUrl(value?: string | null): URL | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return /^https?:$/.test(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

/**
 * Parses a site URL typed by an admin ("mdkimmobilier.com", "https://www.x.com/", ...)
 * into a bare origin. Returns null for empty/invalid values, for localhost (the seed
 * default) and for *.netlify.app, which must never end up in canonical URLs, sitemaps or
 * social previews.
 */
export function normalizeSiteOrigin(value?: string | null): string | null {
  const url = parseSiteUrl(value);
  return url && !isIgnoredHostname(url.hostname) ? url.origin : null;
}

/**
 * True for an address that is not the public domain: localhost (the starter default
 * "http://localhost:3000") or a *.netlify.app address.
 */
export function isIgnoredSiteUrl(value?: string | null) {
  const url = parseSiteUrl(value);
  return Boolean(url && isIgnoredHostname(url.hostname));
}

/**
 * Absolute origin of the public site: the admin setting when it is a real domain,
 * otherwise the deploy environment (NEXT_PUBLIC_SITE_URL, then Netlify's URL), skipping
 * localhost and *.netlify.app values.
 * Never throws — a bad value used to make `new URL()` crash every page's metadata.
 */
export function resolveSiteOrigin(siteUrlSetting?: string | null): string {
  return (
    normalizeSiteOrigin(siteUrlSetting) ??
    normalizeSiteOrigin(process.env.NEXT_PUBLIC_SITE_URL) ??
    normalizeSiteOrigin(process.env.URL) ??
    (process.env.NODE_ENV === "production" ? PRODUCTION_FALLBACK_ORIGIN : "http://localhost:3000")
  );
}

/** Absolute URL for a site path or media URL (already-absolute URLs are returned as-is). */
export function absoluteUrl(origin: string, pathOrUrl: string) {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  if (pathOrUrl.startsWith("//")) return `https:${pathOrUrl}`;
  return `${origin}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

/** Absolute, locale-prefixed URL of a public page (French is unprefixed, English is /en). */
export function localizedUrl(origin: string, path: string, locale: Locale) {
  return absoluteUrl(origin, localizePath(path, locale));
}
