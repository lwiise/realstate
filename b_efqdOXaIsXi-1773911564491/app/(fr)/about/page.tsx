import { AboutPage, aboutMetadata } from "@/components/site-pages/about-page";

export const revalidate = 3600;

export function generateMetadata() {
  return aboutMetadata("fr");
}

export default function Page() {
  return <AboutPage locale="fr" />;
}
