import { DailyRentPage, dailyRentMetadata } from "@/components/site-pages/daily-rent-page";

export const revalidate = 3600;

export function generateMetadata() {
  return dailyRentMetadata("en");
}

export default function Page() {
  return <DailyRentPage locale="en" />;
}
