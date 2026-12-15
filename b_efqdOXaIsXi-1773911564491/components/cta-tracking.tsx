"use client";

import { useEffect } from "react";
import { contactEventForHref, trackEvent } from "@/lib/analytics";

/**
 * Counts clicks on the site's calls to action in Google Analytics:
 * - WhatsApp, phone, e-mail and social links anywhere on the site, found from the link
 *   itself (whatsapp_click, phone_click, email_click, social_click);
 * - other links marked data-cta="name" (cta_click).
 * Where the click happened goes in cta_location: the nearest data-cta-section
 * (on the link or an element around it), or "other".
 */
export function CtaTracking() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      const ctaLocation = link.closest("[data-cta-section]")?.getAttribute("data-cta-section") || "other";
      const contactEvent = contactEventForHref(link.getAttribute("href") ?? "");
      if (contactEvent) {
        trackEvent(contactEvent.name, { cta_location: ctaLocation, ...contactEvent.params });
        return;
      }
      const ctaName = link.getAttribute("data-cta");
      if (ctaName) {
        trackEvent("cta_click", { cta_name: ctaName, cta_location: ctaLocation, link_url: link.href });
      }
    };
    // Capture phase: counted even if a component stops the click from bubbling.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
