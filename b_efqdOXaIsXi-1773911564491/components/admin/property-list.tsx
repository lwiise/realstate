"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { deletePropertyAction } from "@/app/admin/actions";
import { AdminDeleteSubmit } from "@/components/admin/admin-delete-submit";
import { isAreaToReview } from "@/lib/area";
import type { ListingStatus } from "@/lib/cms-types";
import { formatArea } from "@/lib/data";

export interface AdminPropertyRow {
  id: number;
  title: string;
  slug: string;
  transactionTypeId: number;
  transactionType: string;
  propertyTypeId: number;
  propertyType: string;
  status: ListingStatus;
  featured: boolean;
  isUnavailable: boolean;
  city: string;
  neighborhood: string;
  area: number | null;
}

export interface AdminPropertyFilters {
  q: string;
  type: string;
  transaction: string;
  status: string;
  // "surface": only listings whose surface needs checking (e.g. 299,45 m²).
  check: string;
}

interface PropertyListProps {
  properties: AdminPropertyRow[];
  propertyTypes: Array<{ id: number; label: string }>;
  transactionTypes: Array<{ id: number; label: string }>;
  initialFilters: AdminPropertyFilters;
}

const statusLabels: Record<ListingStatus, string> = {
  draft: "Brouillon",
  published: "Publié",
  archived: "Archivé",
};

const selectClassName =
  "h-11 w-full rounded-md border border-border bg-background px-3 text-sm md:w-auto md:min-w-44";

// Lowercase + strip accents so "medina" finds "Médina" and "elegance" finds "Élégance".
function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function buildQueryString(filters: AdminPropertyFilters) {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.type) params.set("type", filters.type);
  if (filters.transaction) params.set("transaction", filters.transaction);
  if (filters.status) params.set("status", filters.status);
  if (filters.check) params.set("check", filters.check);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function PropertyList({
  properties,
  propertyTypes,
  transactionTypes,
  initialFilters,
}: PropertyListProps) {
  const [filters, setFilters] = useState<AdminPropertyFilters>(initialFilters);
  const deferredQuery = useDeferredValue(filters.q);
  const searchRef = useRef<HTMLInputElement>(null);

  const searchIndex = useMemo(
    () =>
      properties.map((property) => ({
        property,
        haystack: normalize(
          [
            property.title,
            property.slug,
            property.city,
            property.neighborhood,
            property.transactionType,
            property.propertyType,
            `#${property.id}`,
          ].join(" ")
        ),
      })),
    [properties]
  );

  const typeCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const property of properties) {
      counts.set(property.propertyTypeId, (counts.get(property.propertyTypeId) ?? 0) + 1);
    }
    return counts;
  }, [properties]);

  const areaReviewCount = useMemo(
    () => properties.filter((property) => isAreaToReview(property.area)).length,
    [properties]
  );

  const visibleProperties = useMemo(() => {
    const tokens = normalize(deferredQuery).split(/\s+/).filter(Boolean);
    return searchIndex
      .filter(({ property, haystack }) => {
        if (filters.type && String(property.propertyTypeId) !== filters.type) return false;
        if (filters.transaction && String(property.transactionTypeId) !== filters.transaction) return false;
        if (filters.status && property.status !== filters.status) return false;
        if (filters.check === "surface" && !isAreaToReview(property.area)) return false;
        return tokens.every((token) => haystack.includes(token));
      })
      .map(({ property }) => property);
  }, [searchIndex, deferredQuery, filters.type, filters.transaction, filters.status, filters.check]);

  const queryString = buildQueryString(filters);

  // Keep the filters in the URL (without a server round trip) so a reload, or coming
  // back from the edit page, shows the same filtered list.
  useEffect(() => {
    const nextUrl = `${window.location.pathname}${queryString}`;
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [queryString]);

  // "/" focuses the search box (like most admin tools), unless the user is typing elsewhere.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;
      if (event.key === "/" && !isTyping) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const hasActiveFilters = Boolean(
    filters.q.trim() || filters.type || filters.transaction || filters.status || filters.check
  );
  const emptyFilters: AdminPropertyFilters = { q: "", type: "", transaction: "", status: "", check: "" };
  const updateFilter = (key: keyof AdminPropertyFilters, value: string) =>
    setFilters((current) => ({ ...current, [key]: value }));

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
          <label className="relative block md:min-w-72 md:flex-1">
            <span className="sr-only">Rechercher une propriété</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={searchRef}
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={filters.q}
              onChange={(event) => updateFilter("q", event.target.value)}
              placeholder="Rechercher par titre, ville, quartier, slug ou #id…"
              autoComplete="off"
              className="h-11 w-full rounded-md border border-border bg-background pl-10 pr-10 text-sm"
            />
            {filters.q ? (
              <button
                type="button"
                onClick={() => {
                  updateFilter("q", "");
                  searchRef.current?.focus();
                }}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                aria-label="Effacer la recherche"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </label>

          <label className="block">
            <span className="sr-only">Type de propriété</span>
            <select
              value={filters.type}
              onChange={(event) => updateFilter("type", event.target.value)}
              className={selectClassName}
            >
              <option value="">Tous les types</option>
              {propertyTypes.map((type) => (
                <option key={type.id} value={String(type.id)}>
                  {type.label} ({typeCounts.get(type.id) ?? 0})
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="sr-only">Type de transaction</span>
            <select
              value={filters.transaction}
              onChange={(event) => updateFilter("transaction", event.target.value)}
              className={selectClassName}
            >
              <option value="">Toutes les transactions</option>
              {transactionTypes.map((type) => (
                <option key={type.id} value={String(type.id)}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="sr-only">Statut</span>
            <select
              value={filters.status}
              onChange={(event) => updateFilter("status", event.target.value)}
              className={selectClassName}
            >
              <option value="">Tous les statuts</option>
              {(Object.keys(statusLabels) as ListingStatus[]).map((status) => (
                <option key={status} value={status}>
                  {statusLabels[status]}
                </option>
              ))}
            </select>
          </label>

          {areaReviewCount > 0 || filters.check ? (
            <button
              type="button"
              aria-pressed={filters.check === "surface"}
              onClick={() => updateFilter("check", filters.check === "surface" ? "" : "surface")}
              className={`h-11 rounded-md border px-4 text-xs uppercase tracking-wide transition-colors ${
                filters.check === "surface"
                  ? "border-amber-500 bg-amber-50 text-amber-800"
                  : "border-amber-300 text-amber-800 hover:border-amber-500"
              }`}
            >
              Surfaces à vérifier ({areaReviewCount})
            </button>
          ) : null}

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => setFilters(emptyFilters)}
              className="h-11 rounded-md border border-border px-4 text-xs uppercase tracking-wide transition-colors hover:border-gold"
            >
              Réinitialiser
            </button>
          ) : null}
        </div>
        <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">
          {hasActiveFilters
            ? `${visibleProperties.length} propriété${visibleProperties.length > 1 ? "s" : ""} sur ${properties.length}`
            : `${properties.length} propriété${properties.length > 1 ? "s" : ""}`}
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-sm">
            <thead className="bg-secondary">
              <tr className="text-left">
                <th className="px-4 py-3">Titre</th>
                <th className="px-4 py-3">Transaction</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3">Mise en avant</th>
                <th className="px-4 py-3">Localisation</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleProperties.map((property) => (
                <tr key={property.id}>
                  <td className="min-w-64 px-4 py-4">
                    <Link href={`/admin/properties/${property.id}`} className="group block">
                      <p className="font-medium text-foreground group-hover:text-gold">{property.title}</p>
                      <p className="text-xs text-muted-foreground">
                        #{property.id} · /{property.slug}
                      </p>
                    </Link>
                    {isAreaToReview(property.area) ? (
                      <p className="mt-1 inline-block rounded bg-amber-50 px-2 py-0.5 text-xs text-amber-800">
                        Surface à vérifier : {formatArea(property.area)}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-4 text-muted-foreground">{property.transactionType}</td>
                  <td className="px-4 py-4 text-muted-foreground">{property.propertyType}</td>
                  <td className="px-4 py-4 text-muted-foreground">
                    {statusLabels[property.status] ?? property.status}
                    {property.isUnavailable ? (
                      <span className="mt-1 block text-xs text-red-600">Vendu / Loué</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-4 text-muted-foreground">{property.featured ? "Oui" : "Non"}</td>
                  <td className="px-4 py-4 text-muted-foreground">
                    {property.city}, {property.neighborhood}
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/admin/properties/${property.id}`}
                        className="rounded-md border border-border px-3 py-2 text-xs uppercase tracking-wide transition-colors hover:border-gold"
                      >
                        Modifier
                      </Link>
                      {property.status === "published" ? (
                        <a
                          href={`/property/${encodeURIComponent(property.slug)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md border border-border px-3 py-2 text-xs uppercase tracking-wide transition-colors hover:border-gold"
                        >
                          Voir
                        </a>
                      ) : null}
                      <form action={deletePropertyAction}>
                        <input type="hidden" name="id" value={property.id} />
                        <input type="hidden" name="slug" value={property.slug} />
                        <input type="hidden" name="returnQuery" value={queryString} />
                        <AdminDeleteSubmit
                          confirmMessage={`Supprimer définitivement « ${property.title} » ? Cette action est irréversible.`}
                        />
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {visibleProperties.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="font-serif text-xl text-foreground">
              {properties.length === 0 ? "Aucune propriété pour le moment" : "Aucune propriété ne correspond"}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={() => setFilters(emptyFilters)}
                className="mt-4 rounded-md border border-border px-4 py-2 text-xs uppercase tracking-wide transition-colors hover:border-gold"
              >
                Réinitialiser les filtres
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
