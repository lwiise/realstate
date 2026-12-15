"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import type { Locale } from "@/lib/cms-types";

/** Opens the phone's share sheet (WhatsApp, SMS...) or copies the link on desktop. */
export function ShareButton({ title, locale }: { title: string; locale: Locale }) {
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        trackEvent("share", { method: "share_sheet", content_type: "property", item_id: title });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      trackEvent("share", { method: "copy_link", content_type: "property", item_id: title });
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(locale === "en" ? "Copy this link:" : "Copiez ce lien :", url);
    }
  };

  return (
    <button
      type="button"
      onClick={share}
      className="flex items-center gap-2 px-6 py-3 border border-border hover:border-gold transition-colors"
    >
      {copied ? <Check className="w-4 h-4 text-gold" /> : <Share2 className="w-4 h-4" />}
      <span className="text-sm" aria-live="polite">
        {copied ? (locale === "en" ? "Link copied" : "Lien copié") : locale === "en" ? "Share" : "Partager"}
      </span>
    </button>
  );
}
