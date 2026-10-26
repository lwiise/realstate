import { BuyPage, buyMetadata } from "@/components/site-pages/buy-page";

export const revalidate = 3600;

export function generateMetadata() {
  return buyMetadata("fr");
}

export default function Page() {
  return <BuyPage locale="fr" />;
}
