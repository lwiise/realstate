import { PropertyPage, propertyMetadata } from "@/components/site-pages/property-page";

type Props = { params: Promise<{ slug: string }> };

export const revalidate = 3600;

// Each listing is rendered on its first visit, then served from the cache until an
// admin change (or the hourly refresh) regenerates it.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  return propertyMetadata(slug, "fr");
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  return <PropertyPage slug={slug} locale="fr" />;
}
