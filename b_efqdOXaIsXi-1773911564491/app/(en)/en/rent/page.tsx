import { RentPage, rentMetadata } from "@/components/site-pages/rent-page";

export const revalidate = 3600;

export function generateMetadata() {
  return rentMetadata("en");
}

export default function Page() {
  return <RentPage locale="en" />;
}
