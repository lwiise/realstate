import { ContactPage, contactMetadata } from "@/components/site-pages/contact-page";

export const revalidate = 3600;

export function generateMetadata() {
  return contactMetadata("en");
}

export default function Page() {
  return <ContactPage locale="en" />;
}
