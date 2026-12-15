"use client";

import { useState } from "react";
import type { Locale } from "@/lib/cms-types";
import { buildWhatsAppLink } from "@/lib/data";
import { WhatsAppIcon } from "@/components/whatsapp-icon";

interface ContactFormProps {
  propertyTitle: string;
  whatsappPhone?: string | null;
  locale?: Locale;
}

/**
 * The visitor writes (or keeps) a message and the button opens the WhatsApp chat with it.
 * The button is a plain link, not a script, so it behaves the same on iPhone and Android
 * and already works before the page's scripts have loaded.
 */
export function ContactForm({ propertyTitle, whatsappPhone, locale = "fr" }: ContactFormProps) {
  const text = {
    defaultMessage: locale === "en"
      ? `Hello, I am interested in "${propertyTitle}" and would like to schedule a viewing.`
      : `Bonjour, je suis intéressé par "${propertyTitle}" et je souhaite organiser une visite.`,
    title: locale === "en" ? "Send an inquiry" : "Envoyer une demande",
    message: "Message",
    submit: locale === "en" ? "Send on WhatsApp" : "Envoyer sur WhatsApp",
  };
  const [message, setMessage] = useState(text.defaultMessage);
  const whatsappHref = buildWhatsAppLink(whatsappPhone, message.trim() || text.defaultMessage);

  return (
    <div data-cta-section="listing_form" className="bg-secondary p-6">
      <h3 className="font-serif text-xl mb-6">{text.title}</h3>
      <div className="space-y-4">
        <div>
          <label htmlFor="message" className="block text-xs text-muted-foreground mb-2 uppercase tracking-wide">
            {text.message}
          </label>
          <textarea
            id="message"
            rows={5}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className="w-full px-4 py-3 border border-border bg-white focus:outline-none focus:border-gold transition-colors resize-none text-base md:text-sm"
          />
        </div>
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full h-12 bg-[#25D366] text-white hover:bg-[#20BA5A] transition-colors font-medium text-sm tracking-wide uppercase flex items-center justify-center gap-2"
        >
          <WhatsAppIcon className="w-5 h-5" />
          {text.submit}
        </a>
      </div>
    </div>
  );
}
