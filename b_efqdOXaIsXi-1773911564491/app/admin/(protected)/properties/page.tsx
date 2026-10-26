import Link from "next/link";
import { PropertyList, type AdminPropertyRow } from "@/components/admin/property-list";
import { getProperties, getPropertyTypes, getTransactionTypes } from "@/lib/admin-cms";
import type { Property, PropertyType, TransactionType } from "@/lib/cms-types";

interface AdminPropertiesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function toValue(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function AdminPropertiesPage({ searchParams }: AdminPropertiesPageProps) {
  const params = await searchParams;
  const [properties, propertyTypes, transactionTypes]: [Property[], PropertyType[], TransactionType[]] =
    await Promise.all([
      getProperties({}, { includeDrafts: true }),
      getPropertyTypes({ includeInactive: true }),
      getTransactionTypes({ includeInactive: true }),
    ]);

  // Only the columns the list needs are sent to the browser (not descriptions/galleries),
  // so the page stays light even with hundreds of listings.
  const rows: AdminPropertyRow[] = properties.map((property) => ({
    id: property.id,
    title: property.title,
    slug: property.slug,
    transactionTypeId: property.transactionTypeId,
    transactionType: property.transactionType,
    propertyTypeId: property.propertyTypeId,
    propertyType: property.propertyType,
    status: property.status,
    featured: property.featured,
    isUnavailable: property.isUnavailable,
    city: property.city,
    neighborhood: property.neighborhood,
    area: property.area ?? null,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">Propriétés</p>
          <h1 className="mt-2 font-serif text-3xl text-foreground">Gestion des annonces</h1>
        </div>
        <Link
          href="/admin/properties/new"
          className="cta-dark-button inline-flex w-fit rounded-md px-4 py-3 text-xs uppercase tracking-wide"
        >
          Ajouter une propriété
        </Link>
      </div>

      <PropertyList
        properties={rows}
        propertyTypes={propertyTypes.map((type) => ({ id: type.id, label: type.label }))}
        transactionTypes={transactionTypes.map((type) => ({ id: type.id, label: type.label }))}
        initialFilters={{
          q: toValue(params.q),
          type: toValue(params.type),
          transaction: toValue(params.transaction),
          status: toValue(params.status),
          check: toValue(params.check),
        }}
      />
    </div>
  );
}
