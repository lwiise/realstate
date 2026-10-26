import { PropertiesPage, propertiesMetadata } from "@/components/site-pages/properties-page";

// Filters live in the query string, so this listing is rendered per request (its data
// reads are cached).
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export function generateMetadata({ searchParams }: Props) {
  return propertiesMetadata(searchParams, "fr");
}

export default function Page({ searchParams }: Props) {
  return <PropertiesPage searchParams={searchParams} locale="fr" />;
}
