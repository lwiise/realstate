type EventParams = Record<string, string | number | undefined>;

/**
 * Sends an event to Google Analytics through the Google tag (components/site-document.tsx).
 * Does nothing where the tag isn't loaded (admin, local tests, preview addresses).
 */
export function trackEvent(name: string, params: EventParams = {}) {
  if (typeof window === "undefined") return;
  const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag === "function") gtag("event", name, params);
}

const SOCIAL_NETWORKS: Record<string, string> = {
  "facebook.com": "facebook",
  "fb.com": "facebook",
  "instagram.com": "instagram",
  "linkedin.com": "linkedin",
  "tiktok.com": "tiktok",
  "youtube.com": "youtube",
  "youtu.be": "youtube",
  "x.com": "x",
  "twitter.com": "x",
  "pinterest.com": "pinterest",
  "snapchat.com": "snapchat",
};

/**
 * The event a click on this link counts as, decided from the link itself, so contact
 * buttons added later (or links typed in the admin) are tracked without extra code.
 */
export function contactEventForHref(href: string): { name: string; params?: EventParams } | null {
  if (/^tel:/i.test(href)) return { name: "phone_click" };
  if (/^mailto:/i.test(href)) return { name: "email_click" };
  if (/^whatsapp:/i.test(href)) return { name: "whatsapp_click" };
  let host: string;
  try {
    host = new URL(href, "https://placeholder.invalid").hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
  if (host === "wa.me" || host === "whatsapp.com" || host.endsWith(".whatsapp.com")) return { name: "whatsapp_click" };
  const network = Object.entries(SOCIAL_NETWORKS).find(
    ([domain]) => host === domain || host.endsWith(`.${domain}`)
  )?.[1];
  return network ? { name: "social_click", params: { social_network: network } } : null;
}
