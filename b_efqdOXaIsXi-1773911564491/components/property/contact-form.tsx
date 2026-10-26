"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import type { Locale } from "@/lib/cms-types";
import { submitInquiry } from "@/lib/inquiry-client";

interface ContactFormProps {
  propertyId?: number;
  propertyTitle: string;
  locale?: Locale;
}

export function ContactForm({ propertyId, propertyTitle, locale = "fr" }: ContactFormProps) {
  const text = {
    defaultMessage: locale === "en"
      ? `I am interested in "${propertyTitle}" and would like to schedule a viewing.`
      : `Je suis interesse par "${propertyTitle}" et je souhaite organiser une visite.`,
    sentTitle: locale === "en" ? "Message sent" : "Message envoye",
    sentBody: locale === "en" ? "Thank you. Our team will contact you shortly." : "Merci. Notre equipe vous contactera rapidement.",
    title: locale === "en" ? "Send an inquiry" : "Envoyer une demande",
    name: locale === "en" ? "Name" : "Nom",
    email: "Email",
    phone: locale === "en" ? "Phone" : "Telephone",
    message: "Message",
    namePlaceholder: locale === "en" ? "Your name" : "Votre nom",
    emailPlaceholder: locale === "en" ? "Your email" : "Votre e-mail",
    phonePlaceholder: locale === "en" ? "Your phone" : "Votre telephone",
    sending: locale === "en" ? "Sending..." : "Envoi...",
    submit: locale === "en" ? "Send request" : "Envoyer la demande",
  };
  const [formState, setFormState] = useState({
    name: "",
    email: "",
    phone: "",
    message: text.defaultMessage,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);
    setSubmitError("");

    const result = await submitInquiry(
      {
        propertyId: propertyId ?? null,
        propertyTitle,
        name: formState.name,
        email: formState.email,
        phone: formState.phone,
        message: formState.message,
        sourcePage: "property",
      },
      locale
    );

    setIsSubmitting(false);
    if (result.ok) {
      setIsSubmitted(true);
    } else {
      setSubmitError(result.message);
    }
  };

  if (isSubmitted) {
    return (
      <div className="bg-secondary p-6 text-center">
        <div className="w-16 h-16 bg-gold mx-auto flex items-center justify-center mb-4">
          <Send className="w-6 h-6 text-black" />
        </div>
        <h3 className="font-serif text-xl mb-2">{text.sentTitle}</h3>
        <p className="text-muted-foreground text-sm">
          {text.sentBody}
        </p>
      </div>
    );
  }

  return (
    <div className="bg-secondary p-6">
      <h3 className="font-serif text-xl mb-6">{text.title}</h3>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="name" className="block text-xs text-muted-foreground mb-2 uppercase tracking-wide">
            {text.name}
          </label>
          <input
            type="text"
            id="name"
            autoComplete="name"
            required
            value={formState.name}
            onChange={(event) => setFormState({ ...formState, name: event.target.value })}
            className="w-full h-11 px-4 border border-border bg-white focus:outline-none focus:border-gold transition-colors text-base md:text-sm"
            placeholder={text.namePlaceholder}
          />
        </div>
        <div>
          <label htmlFor="email" className="block text-xs text-muted-foreground mb-2 uppercase tracking-wide">
            {text.email}
          </label>
          <input
            type="email"
            id="email"
            autoComplete="email"
            value={formState.email}
            onChange={(event) => setFormState({ ...formState, email: event.target.value })}
            className="w-full h-11 px-4 border border-border bg-white focus:outline-none focus:border-gold transition-colors text-base md:text-sm"
            placeholder={text.emailPlaceholder}
          />
        </div>
        <div>
          <label htmlFor="phone" className="block text-xs text-muted-foreground mb-2 uppercase tracking-wide">
            {text.phone}
          </label>
          <input
            type="tel"
            id="phone"
            autoComplete="tel"
            required
            value={formState.phone}
            onChange={(event) => setFormState({ ...formState, phone: event.target.value })}
            className="w-full h-11 px-4 border border-border bg-white focus:outline-none focus:border-gold transition-colors text-base md:text-sm"
            placeholder={text.phonePlaceholder}
          />
        </div>
        <div>
          <label htmlFor="message" className="block text-xs text-muted-foreground mb-2 uppercase tracking-wide">
            {text.message}
          </label>
          <textarea
            id="message"
            required
            rows={4}
            value={formState.message}
            onChange={(event) => setFormState({ ...formState, message: event.target.value })}
            className="w-full px-4 py-3 border border-border bg-white focus:outline-none focus:border-gold transition-colors resize-none text-base md:text-sm"
          />
        </div>
        {submitError ? (
          <p role="alert" className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {submitError}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={isSubmitting}
          className="cta-dark-button w-full h-12 font-medium text-sm tracking-wide uppercase disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {isSubmitting ? (
            text.sending
          ) : (
            <>
              <Send className="w-4 h-4" />
              {text.submit}
            </>
          )}
        </button>
      </form>
    </div>
  );
}
