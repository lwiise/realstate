import Link from "next/link";
import { deletePropertyTypeAction } from "@/app/admin/actions";
import { AdminDeleteSubmit } from "@/components/admin/admin-delete-submit";
import { getPropertyTypes } from "@/lib/admin-cms";

export default async function AdminPropertyTypesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { error } = await searchParams;
  const propertyTypes = await getPropertyTypes({ includeInactive: true });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">Taxonomie</p>
          <h1 className="mt-2 font-serif text-3xl text-foreground">Types de propriété</h1>
        </div>
        <Link
          href="/admin/property-types/new"
          className="cta-dark-button inline-flex w-fit rounded-md px-4 py-3 text-xs uppercase tracking-wide"
        >
          Ajouter un type de propriété
        </Link>
      </div>

      {error === "in-use" ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Ce type de propriété est encore utilisé par une ou plusieurs annonces : modifiez d&apos;abord ces annonces, puis
          supprimez-le.
        </p>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-sm">
            <thead className="bg-secondary">
              <tr className="text-left">
                <th className="px-4 py-3">Libellé</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3">Ordre</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {propertyTypes.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-4 font-medium text-foreground">{item.label}</td>
                  <td className="px-4 py-4 text-muted-foreground">{item.slug}</td>
                  <td className="px-4 py-4 text-muted-foreground">
                    {item.isActive ? "Actif" : "Masqué"}
                  </td>
                  <td className="px-4 py-4 text-muted-foreground">{item.sortOrder}</td>
                  <td className="px-4 py-4">
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/admin/property-types/${item.id}`}
                        className="rounded-md border border-border px-3 py-2 text-xs uppercase tracking-wide transition-colors hover:border-gold"
                      >
                        Modifier
                      </Link>
                      <form action={deletePropertyTypeAction}>
                        <input type="hidden" name="id" value={item.id} />
                        <AdminDeleteSubmit />
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
