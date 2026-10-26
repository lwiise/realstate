import { HomePage, homeMetadata } from "@/components/site-pages/home-page";

export const revalidate = 3600;

export function generateMetadata() {
  return homeMetadata("fr");
}

export default function Page() {
  return <HomePage locale="fr" />;
}
