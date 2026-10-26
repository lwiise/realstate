"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Locale, PropertyType, TransactionType } from "@/lib/cms-types";
import { cn } from "@/lib/utils";

interface PropertyFiltersProps {
  transactionTypes: TransactionType[];
  propertyTypes: PropertyType[];
  cities: string[];
  countsByTransaction: Record<string, number>;
  locale?: Locale;
  value: {
    transaction?: string;
    type?: string;
    city?: string;
    keyword?: string;
    minPrice?: string;
    maxPrice?: string;
    featured?: boolean;
  };
}

// 16px on phones: iOS Safari zooms the page into any smaller input that gets focus.
const fieldClassName = "h-11 rounded-md border border-border bg-background px-3 text-base md:text-sm";

export function PropertyFilters({
  transactionTypes,
  propertyTypes,
  cities,
  countsByTransaction,
  locale = "fr",
  value,
}: PropertyFiltersProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [keyword, setKeyword] = useState(value.keyword ?? "");
  const [minPrice, setMinPrice] = useState(value.minPrice ?? "");
  const [maxPrice, setMaxPrice] = useState(value.maxPrice ?? "");
  const keywordRef = useRef<HTMLInputElement>(null);
  const minPriceRef = useRef<HTMLInputElement>(null);
  const maxPriceRef = useRef<HTMLInputElement>(null);

  // Follow the URL (back/forward, "clear filters"), but never overwrite a field while the
  // visitor is typing in it: a slow server answer used to replace "marrakech" by "mar".
  useEffect(() => {
    if (document.activeElement !== keywordRef.current) setKeyword(value.keyword ?? "");
  }, [value.keyword]);
  useEffect(() => {
    if (document.activeElement !== minPriceRef.current) setMinPrice(value.minPrice ?? "");
  }, [value.minPrice]);
  useEffect(() => {
    if (document.activeElement !== maxPriceRef.current) setMaxPrice(value.maxPrice ?? "");
  }, [value.maxPrice]);

  const urlFilters = useMemo(
    () => ({
      transaction: value.transaction ?? "",
      type: value.type ?? "",
      city: value.city ?? "",
      keyword: value.keyword ?? "",
      minPrice: value.minPrice ?? "",
      maxPrice: value.maxPrice ?? "",
      featured: value.featured ? "1" : "",
    }),
    [value.city, value.featured, value.keyword, value.maxPrice, value.minPrice, value.transaction, value.type]
  );

  // The filters the visitor asked for last. A click and some typing can both happen
  // before the server answers, so each new URL is built from this instead of from props
  // that may still describe the previous page (that race undid "clear filters").
  const requestedRef = useRef(urlFilters);
  useEffect(() => {
    requestedRef.current = urlFilters;
  }, [urlFilters]);

  const updateQuery = (updates: Partial<Record<keyof typeof urlFilters, string | boolean>>) => {
    const next = { ...requestedRef.current, keyword: keyword.trim(), minPrice, maxPrice };
    for (const [key, rawValue] of Object.entries(updates)) {
      next[key as keyof typeof next] = typeof rawValue === "boolean" ? (rawValue ? "1" : "") : (rawValue ?? "");
    }
    requestedRef.current = next;

    // Any filter change starts again from page 1 (no "page" param).
    const params = new URLSearchParams();
    Object.entries(next).forEach(([key, stringValue]) => {
      if (stringValue) params.set(key, stringValue);
    });
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  // Typed fields apply after a short pause — and only when they differ from what was
  // last requested (this effect used to fire on load, re-rendering the whole listing).
  useEffect(() => {
    const requested = requestedRef.current;
    if (keyword.trim() === requested.keyword && minPrice === requested.minPrice && maxPrice === requested.maxPrice) {
      return;
    }
    const timeout = window.setTimeout(() => updateQuery({}), 400);

    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyword, minPrice, maxPrice, urlFilters]);

  const text = {
    all: locale === "en" ? "All" : "Tous",
    keyword: locale === "en" ? "Search by keyword" : "Recherche par mot-clé",
    propertyType: locale === "en" ? "Property type" : "Type de bien",
    allPropertyTypes: locale === "en" ? "All property types" : "Tous les types de biens",
    city: locale === "en" ? "City" : "Ville",
    allCities: locale === "en" ? "All cities" : "Toutes les villes",
    minPrice: locale === "en" ? "Min price" : "Prix min",
    maxPrice: locale === "en" ? "Max price" : "Prix max",
    featuredOnly: locale === "en" ? "Featured properties only" : "Biens en vedette seulement",
    clear: locale === "en" ? "Clear filters" : "Effacer les filtres",
    search: locale === "en" ? "Search properties" : "Rechercher un bien",
  };
  const digitsOnly = (input: string) => input.replace(/\D/g, "");

  return (
    <form role="search" aria-label={text.search} onSubmit={(event) => event.preventDefault()} className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => updateQuery({ transaction: "" })}
          aria-pressed={!value.transaction}
          className={cn(
            "px-4 py-2 text-sm border transition-colors",
            !value.transaction ? "bg-black text-white border-black" : "border-border text-foreground hover:border-gold"
          )}
        >
          {text.all} ({Object.values(countsByTransaction).reduce((total, count) => total + count, 0)})
        </button>
        {transactionTypes.map((type) => (
          <button
            key={type.id}
            type="button"
            onClick={() => updateQuery({ transaction: type.slug, type: "", city: "", featured: false })}
            aria-pressed={value.transaction === type.slug}
            className={cn(
              "px-4 py-2 text-sm border transition-colors",
              value.transaction === type.slug
                ? "bg-black text-white border-black"
                : "border-border text-foreground hover:border-gold"
            )}
          >
            {type.label} ({countsByTransaction[type.slug] ?? 0})
          </button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        <input
          ref={keywordRef}
          type="search"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder={text.keyword}
          aria-label={text.keyword}
          enterKeyHint="search"
          className={`${fieldClassName} xl:col-span-2`}
        />
        <select
          value={value.type ?? ""}
          onChange={(event) => updateQuery({ type: event.target.value })}
          aria-label={text.propertyType}
          className={fieldClassName}
        >
          <option value="">{text.allPropertyTypes}</option>
          {propertyTypes.map((type) => (
            <option key={type.id} value={type.slug}>
              {type.label}
            </option>
          ))}
        </select>
        <select
          value={value.city ?? ""}
          onChange={(event) => updateQuery({ city: event.target.value })}
          aria-label={text.city}
          className={fieldClassName}
        >
          <option value="">{text.allCities}</option>
          {cities.map((city) => (
            <option key={city} value={city}>
              {city}
            </option>
          ))}
        </select>
        {/* Text + numeric keyboard instead of type=number, whose value changes when the
            page is scrolled with the field focused. */}
        <input
          ref={minPriceRef}
          type="text"
          inputMode="numeric"
          value={minPrice}
          onChange={(event) => setMinPrice(digitsOnly(event.target.value))}
          placeholder={text.minPrice}
          aria-label={text.minPrice}
          className={fieldClassName}
        />
        <input
          ref={maxPriceRef}
          type="text"
          inputMode="numeric"
          value={maxPrice}
          onChange={(event) => setMaxPrice(digitsOnly(event.target.value))}
          placeholder={text.maxPrice}
          aria-label={text.maxPrice}
          className={fieldClassName}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-3 rounded-md border border-border px-4 py-2 text-sm">
          <input
            type="checkbox"
            checked={Boolean(value.featured)}
            onChange={(event) => updateQuery({ featured: event.target.checked })}
          />
          {text.featuredOnly}
        </label>
        <button
          type="button"
          onClick={() => {
            setKeyword("");
            setMinPrice("");
            setMaxPrice("");
            requestedRef.current = { transaction: "", type: "", city: "", keyword: "", minPrice: "", maxPrice: "", featured: "" };
            router.replace(pathname, { scroll: false });
          }}
          className="rounded-md border border-border px-4 py-2 text-xs uppercase tracking-wide transition-colors hover:border-gold"
        >
          {text.clear}
        </button>
      </div>
    </form>
  );
}
