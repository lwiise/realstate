import { BuyPage, buyMetadata } from "@/components/site-pages/buy-page";

export const revalidate = 3600;

export function generateMetadata() {
  return buyMetadata("en");
}

export default function Page() {
  return <BuyPage locale="en" />;
}
