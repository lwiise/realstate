import { trackEvent } from "@/lib/analytics";
import type { Locale } from "@/lib/cms-types";

export interface InquiryPayload {
  propertyId?: number | null;
  propertyTitle?: string | null;
  name: string;
  email?: string;
  phone: string;
  message: string;
  sourcePage: string;
}

/**
 * Sends a lead from the browser. Never throws: returns a message to show when the
 * request fails (the forms used to stay stuck on "Envoi..." after a network error and
 * silently ignore server errors — the visitor thought the message was sent).
 */
export async function submitInquiry(
  payload: InquiryPayload,
  locale: Locale
): Promise<{ ok: true } | { ok: false; message: string }> {
  const failure =
    locale === "en"
      ? "Your message could not be sent. Check your connection and try again, or contact us by phone or WhatsApp."
      : "Votre message n'a pas pu être envoyé. Vérifiez votre connexion et réessayez, ou contactez-nous par téléphone ou WhatsApp.";
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch("/api/inquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (response.ok) {
      trackEvent("generate_lead", { form_location: payload.sourcePage });
      return { ok: true };
    }
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    return { ok: false, message: response.status === 400 && data?.error ? data.error : failure };
  } catch {
    return { ok: false, message: failure };
  } finally {
    window.clearTimeout(timeout);
  }
}
