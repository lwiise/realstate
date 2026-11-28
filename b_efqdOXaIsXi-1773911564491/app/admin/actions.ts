"use server";

import { after } from "next/server";
import { revalidatePath, revalidateTag, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdminUser, requireAdminUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  FooterSettings,
  NavigationSettings,
  PageContentMap,
  PageKey,
  PageRecord,
  Property,
  PropertyType,
  SiteSettings,
  TransactionType,
} from "@/lib/cms-types";
import {
  CMS_CACHE_TAG,
  deleteAgent,
  deleteProperty,
  deletePropertyType,
  deleteTransactionType,
  updateFooterSettings,
  updateNavigationSettings,
  updatePageContent,
  updateSiteSettings,
  upsertAgent,
  upsertProperty,
  upsertPropertyType,
  upsertTransactionType,
} from "@/lib/cms";
// Actions read through the UNCACHED admin readers: the public cache can be a step behind
// right after a save (e.g. a just-created transaction type, or the previous French text).
import {
  getAgentById,
  getFooterSettings,
  getNavigationSettings,
  getPageContent,
  getPropertyById,
  getPropertySlugs,
  getPropertyTypes,
  getSiteSettings,
  getTransactionTypes,
} from "@/lib/admin-cms";
import { getPendingEntities, markTranslationPending, syncEntityTranslation } from "@/lib/translation-service";
import type { TranslatableEntityType } from "@/lib/translation-service";
import { testGeminiConnection } from "@/lib/gemini-translate";
import type { GeminiTestResult } from "@/lib/gemini-translate";
import { getSeedPage } from "@/lib/seed-data";
import { isIgnoredSiteUrl, normalizeSiteOrigin } from "@/lib/site-url";
import { slugify } from "@/lib/slug";

export type AdminSaveResult = { ok: true; redirectTo: string } | { ok: false; message: string };

function getValue(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function getOptionalValue(formData: FormData, key: string) {
  const value = getValue(formData, key);
  return value || null;
}

function getNumberValue(formData: FormData, key: string) {
  const value = getValue(formData, key);
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function getBooleanValue(formData: FormData, key: string) {
  return formData.get(key) === "on";
}

function getJsonValue<T>(formData: FormData, key: string, fallback: T): T {
  const value = getValue(formData, key);
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/** Thrown inside a save to show `message` to the admin (their form stays filled in). */
class AdminInputError extends Error {}

/**
 * Reads a number field exactly as typed. Rejects (instead of silently dropping) values
 * that are not numbers, negative, or not whole when a count is expected.
 */
function readNumberField(
  formData: FormData,
  key: string,
  label: string,
  options: { required?: boolean; integer?: boolean } = {}
) {
  const raw = getValue(formData, key).replace(/[\s  ]/g, "").replace(",", ".");
  if (!raw) {
    if (options.required) throw new AdminInputError(`Le champ « ${label} » est obligatoire.`);
    return null;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new AdminInputError(`« ${label} » doit être un nombre positif (valeur saisie : ${getValue(formData, key)}).`);
  }
  if (options.integer && !Number.isInteger(value)) {
    throw new AdminInputError(`« ${label} » doit être un nombre entier (valeur saisie : ${getValue(formData, key)}).`);
  }
  return value;
}

// A blank/invalid currency code or locale makes Intl.NumberFormat throw, which used to
// crash every page that renders a price. Validate here and fall back to the site default.
function normalizeCurrency(code: string, locale: string) {
  const fallbackCode = "MAD";
  const fallbackLocale = "fr-MA";
  const safeCode = code.trim().toUpperCase() || fallbackCode;
  const safeLocale = locale.trim() || fallbackLocale;
  try {
    new Intl.NumberFormat(safeLocale, { style: "currency", currency: safeCode }).format(1);
    return { currencyCode: safeCode, currencyLocale: safeLocale };
  } catch {
    return { currencyCode: fallbackCode, currencyLocale: fallbackLocale };
  }
}

/**
 * Refreshes the whole public site after an admin write. Every page shares the navbar,
 * footer and listing blocks, so the root layout (= every page, French and English) is
 * revalidated, and the cached CMS reads are expired IMMEDIATELY (updateTag) — the old
 * revalidateTag(..., "max") served the previous data once more, so the first visit after
 * a save still showed the old values.
 */
function revalidateSite() {
  updateTag(CMS_CACHE_TAG);
  revalidatePath("/", "layout");
}

/**
 * Generates the English version after the response has been sent: the AI call takes
 * seconds and used to make saves slow or exceed the hosting time limit. The entity is
 * flagged "needs_translation" first (cheap), so the admin badge is accurate meanwhile and
 * the "Traductions" page can retry it if the background job doesn't finish.
 */
async function translateAfterResponse(
  entityType: TranslatableEntityType,
  entityId: string | number,
  entity: Record<string, unknown>
) {
  const needsTranslation = await markTranslationPending(entityType, entityId, entity);
  if (!needsTranslation) return;
  try {
    after(async () => {
      const result = await syncEntityTranslation(entityType, entityId, entity);
      if (result.status === "translated" && !result.skipped) {
        revalidateTag(CMS_CACHE_TAG, { expire: 0 });
        revalidatePath("/", "layout");
      }
    });
  } catch (error) {
    // A host without background work: the save itself succeeded, and the entity stays
    // flagged "needs_translation" for the Traductions page — never fail the save here.
    console.warn("[translation] Background translation unavailable:", error);
  }
}

function withSavedParam(path: string) {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}saved=1`;
}

function describeSaveError(error: unknown) {
  const code = typeof error === "object" && error !== null ? String((error as { code?: unknown }).code ?? "") : "";
  const constraint =
    typeof error === "object" && error !== null ? String((error as { constraint?: unknown }).constraint ?? "") : "";
  if (code === "23505") {
    if (constraint.includes("email")) return "Cette adresse e-mail est déjà utilisée par un autre agent.";
    if (constraint.includes("slug")) return "Ce slug (adresse de la page) est déjà utilisé. Choisissez-en un autre.";
    return "Cet élément existe déjà (valeur en double).";
  }
  if (code === "23503") return "Un élément lié (type, agent...) n'existe plus. Rechargez la page puis réessayez.";
  if (code === "22003") return "Un des nombres saisis est trop grand.";
  return "L'enregistrement a échoué à cause d'une erreur serveur. Vos modifications sont conservées : réessayez dans un instant.";
}

/**
 * Runs an admin save and reports the outcome instead of throwing, so the form keeps
 * everything that was typed. An expired session is reported too (log in again in
 * another tab, then save) rather than redirecting away and losing the form.
 */
async function runAdminSave(save: () => Promise<string>): Promise<AdminSaveResult> {
  if (!(await getCurrentAdminUser())) {
    return {
      ok: false,
      message:
        "Votre session a expiré. Reconnectez-vous dans un autre onglet (/admin/login), puis cliquez à nouveau sur Enregistrer : vos modifications sont conservées.",
    };
  }
  try {
    return { ok: true, redirectTo: await save() };
  } catch (error) {
    if (error instanceof AdminInputError) {
      return { ok: false, message: error.message };
    }
    console.error("[admin] Save failed", error);
    return { ok: false, message: describeSaveError(error) };
  }
}

function derivePriceModeFromTransactionType(transactionType?: {
  slug: string;
  label: string;
  routePath: string;
}): Property["priceMode"] {
  const normalized = [
    transactionType?.slug ?? "",
    transactionType?.label ?? "",
    transactionType?.routePath ?? "",
  ]
    .join(" ")
    .toLowerCase();

  if (normalized.includes("daily") || normalized.includes("journal")) {
    return "daily";
  }

  if (normalized.includes("rent") || normalized.includes("louer") || normalized.includes("location")) {
    return "monthly";
  }

  return "sale";
}

// Uses a light id+slug query (it used to load every listing with its translations).
async function buildUniquePropertySlug(rawSlug: string, title: string, currentId: number | null) {
  const baseSlug = slugify(rawSlug || title);
  const usedSlugs = new Set(
    (await getPropertySlugs())
      .filter((property) => property.id !== currentId)
      .map((property) => property.slug.toLowerCase())
  );

  let nextSlug = baseSlug;
  let suffix = 2;

  while (usedSlugs.has(nextSlug.toLowerCase())) {
    nextSlug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return nextSlug;
}

const LISTING_STATUSES: Property["status"][] = ["draft", "published", "archived"];

export async function loginAdminAction(formData: FormData) {
  const email = getValue(formData, "email");
  const password = getValue(formData, "password");

  if (!email || !password) {
    redirect("/admin/login?error=missing-fields");
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    redirect("/admin/login?error=invalid-credentials");
  }

  redirect("/admin");
}

export async function logoutAdminAction() {
  await requireAdminUser();

  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();

  redirect("/admin/login");
}

export async function savePropertyAction(formData: FormData): Promise<AdminSaveResult> {
  return runAdminSave(async () => {
    const id = getNumberValue(formData, "id");
    const title = getValue(formData, "title");
    const transactionTypeId = getNumberValue(formData, "transactionTypeId");
    const propertyTypeId = getNumberValue(formData, "propertyTypeId");

    if (!title || !transactionTypeId || !propertyTypeId) {
      throw new AdminInputError("Renseignez le titre, le type de transaction et le type de propriété.");
    }

    const transactionTypes: TransactionType[] = await getTransactionTypes({ includeInactive: true });
    const transactionType = transactionTypes.find((item) => item.id === transactionTypeId);
    if (!transactionType) {
      throw new AdminInputError("Ce type de transaction n'existe plus. Rechargez la page puis réessayez.");
    }

    const status = getValue(formData, "status") as Property["status"];
    const slug = await buildUniquePropertySlug(getValue(formData, "slug"), title, id);

    const propertyInput = {
      id: id ?? undefined,
      title,
      slug,
      transactionTypeId,
      propertyTypeId,
      status: LISTING_STATUSES.includes(status) ? status : "draft",
      featured: getBooleanValue(formData, "featured"),
      isUnavailable: getBooleanValue(formData, "isUnavailable"),
      city: getValue(formData, "city"),
      neighborhood: getValue(formData, "neighborhood"),
      fullAddress: getOptionalValue(formData, "fullAddress"),
      price: readNumberField(formData, "price", "Prix", { required: true }) as number,
      priceMode: derivePriceModeFromTransactionType(transactionType),
      priceSuffix: null,
      shortDescription: getValue(formData, "shortDescription"),
      longDescription: getValue(formData, "longDescription"),
      bedrooms: readNumberField(formData, "bedrooms", "Chambres", { integer: true }),
      bathrooms: readNumberField(formData, "bathrooms", "Salles de bain", { integer: true }),
      area: readNumberField(formData, "area", "Surface"),
      areaUnit: "m²",
      features: getJsonValue<string[]>(formData, "features", []),
      images: getJsonValue<string[]>(formData, "images", []),
      coverImage: getOptionalValue(formData, "coverImage"),
      video: getOptionalValue(formData, "video"),
      virtualTourUrl: null,
      agentId: getNumberValue(formData, "agentId"),
      seoTitle: getOptionalValue(formData, "seoTitle"),
      seoDescription: getOptionalValue(formData, "seoDescription"),
      ogImage: getOptionalValue(formData, "ogImage"),
      sortOrder: getNumberValue(formData, "sortOrder") ?? 0,
      publishedAt: null,
    };

    const savedId = await upsertProperty(propertyInput);
    await translateAfterResponse("property", savedId, propertyInput as Record<string, unknown>);
    revalidateSite();
    return withSavedParam(`/admin/properties/${savedId}`);
  });
}

export async function deletePropertyAction(formData: FormData) {
  await requireAdminUser();
  const id = Number(getValue(formData, "id"));
  // Return to the same filtered list. Only a plain query string is accepted, so this
  // can never redirect anywhere but /admin/properties.
  const returnQuery = getValue(formData, "returnQuery");
  await deleteProperty(id);
  revalidateSite();
  redirect(
    `/admin/properties${returnQuery.startsWith("?") && returnQuery.length < 500 ? returnQuery : ""}`
  );
}

export async function saveAgentAction(formData: FormData): Promise<AdminSaveResult> {
  return runAdminSave(async () => {
    const id = getNumberValue(formData, "id");
    const name = getValue(formData, "name");
    if (!name) throw new AdminInputError("Le nom de l'agent est obligatoire.");

    const agentInput = {
      id: id ?? undefined,
      name,
      slug: slugify(getValue(formData, "slug") || name, "agent"),
      role: getValue(formData, "role"),
      phone: getValue(formData, "phone"),
      email: getValue(formData, "email"),
      photoUrl: getOptionalValue(formData, "photoUrl"),
      bio: getOptionalValue(formData, "bio"),
      whatsapp: getOptionalValue(formData, "whatsapp"),
      isPublished: getBooleanValue(formData, "isPublished"),
      sortOrder: getNumberValue(formData, "sortOrder") ?? 0,
      seoTitle: getOptionalValue(formData, "seoTitle"),
      seoDescription: getOptionalValue(formData, "seoDescription"),
    };

    const savedId = await upsertAgent(agentInput);
    await translateAfterResponse("agent", savedId, agentInput as Record<string, unknown>);
    revalidateSite();
    return withSavedParam(`/admin/agents/${savedId}`);
  });
}

export async function deleteAgentAction(formData: FormData) {
  await requireAdminUser();
  await deleteAgent(Number(getValue(formData, "id")));
  revalidateSite();
  redirect("/admin/agents");
}

export async function savePropertyTypeAction(formData: FormData): Promise<AdminSaveResult> {
  return runAdminSave(async () => {
    const id = getNumberValue(formData, "id");
    const label = getValue(formData, "label");
    if (!label) throw new AdminInputError("Le libellé est obligatoire.");

    const propertyTypeInput = {
      id: id ?? undefined,
      label,
      slug: slugify(getValue(formData, "slug") || label, "type"),
      description: getOptionalValue(formData, "description"),
      imageUrl: getOptionalValue(formData, "imageUrl"),
      isActive: getBooleanValue(formData, "isActive"),
      sortOrder: getNumberValue(formData, "sortOrder") ?? 0,
    };

    const savedId = await upsertPropertyType(propertyTypeInput);
    await translateAfterResponse("property-type", savedId, propertyTypeInput as Record<string, unknown>);
    revalidateSite();
    return withSavedParam(`/admin/property-types/${savedId}`);
  });
}

// A type still used by listings can't be deleted: say so on the list page instead of
// showing the generic error screen.
async function deleteTaxonomy(remove: () => Promise<void>, listPath: string) {
  try {
    await remove();
  } catch (error) {
    console.error("[admin] Delete failed", error);
    redirect(`${listPath}?error=in-use`);
  }
  revalidateSite();
  redirect(listPath);
}

export async function deletePropertyTypeAction(formData: FormData) {
  await requireAdminUser();
  await deleteTaxonomy(() => deletePropertyType(Number(getValue(formData, "id"))), "/admin/property-types");
}

export async function saveTransactionTypeAction(formData: FormData): Promise<AdminSaveResult> {
  return runAdminSave(async () => {
    const id = getNumberValue(formData, "id");
    const label = getValue(formData, "label");
    if (!label) throw new AdminInputError("Le libellé est obligatoire.");

    const transactionTypeInput = {
      id: id ?? undefined,
      label,
      slug: slugify(getValue(formData, "slug") || label, "transaction"),
      description: getOptionalValue(formData, "description"),
      imageUrl: getOptionalValue(formData, "imageUrl"),
      isActive: getBooleanValue(formData, "isActive"),
      sortOrder: getNumberValue(formData, "sortOrder") ?? 0,
      routePath: getValue(formData, "routePath"),
      navLabel: getOptionalValue(formData, "navLabel"),
      priceSuffix: getOptionalValue(formData, "priceSuffix"),
      showInNavigation: getBooleanValue(formData, "showInNavigation"),
    };

    const savedId = await upsertTransactionType(transactionTypeInput);
    await translateAfterResponse("transaction-type", savedId, transactionTypeInput as Record<string, unknown>);
    revalidateSite();
    return withSavedParam(`/admin/transaction-types/${savedId}`);
  });
}

export async function deleteTransactionTypeAction(formData: FormData) {
  await requireAdminUser();
  await deleteTaxonomy(() => deleteTransactionType(Number(getValue(formData, "id"))), "/admin/transaction-types");
}

export async function saveNavigationAction(formData: FormData): Promise<AdminSaveResult> {
  return runAdminSave(async () => {
    const links = getJsonValue<Array<{ label?: string; href?: string; isEnabled?: string }>>(
      formData,
      "links",
      []
    ).map((link) => ({
      label: link.label ?? "",
      href: link.href ?? "",
      isEnabled: link.isEnabled === "true",
    }));

    const input: NavigationSettings = {
      logoUrl: getValue(formData, "logoUrl"),
      logoAlt: getValue(formData, "logoAlt"),
      links,
    };

    await updateNavigationSettings(input);
    await translateAfterResponse("navigation-settings", "1", input as unknown as Record<string, unknown>);
    revalidateSite();
    return withSavedParam("/admin/navigation");
  });
}

export async function saveFooterAction(formData: FormData): Promise<AdminSaveResult> {
  return runAdminSave(async () => {
    const parseLinks = (key: string) =>
      getJsonValue<Array<{ label?: string; href?: string; isEnabled?: string }>>(formData, key, []).map(
        (item) => ({
          label: item.label ?? "",
          href: item.href ?? "",
          isEnabled: item.isEnabled === "true",
        })
      );

    const input: FooterSettings = {
      brandText: getValue(formData, "brandText"),
      quickLinks: parseLinks("quickLinks"),
      propertyLinks: parseLinks("propertyLinks"),
      socialLinks: parseLinks("socialLinks"),
      legalLinks: parseLinks("legalLinks"),
    };

    await updateFooterSettings(input);
    await translateAfterResponse("footer-settings", "1", input as unknown as Record<string, unknown>);
    revalidateSite();
    return withSavedParam("/admin/footer");
  });
}

export async function saveSiteSettingsAction(formData: FormData): Promise<AdminSaveResult> {
  return runAdminSave(async () => {
    const { currencyCode, currencyLocale } = normalizeCurrency(
      getValue(formData, "currencyCode"),
      getValue(formData, "currencyLocale")
    );

    // Canonical URLs, the sitemap and social previews are built from this value. A
    // localhost address (the starter default) or a *.netlify.app address is dropped: the
    // company domain is used.
    const rawSiteUrl = getValue(formData, "siteUrl");
    const siteUrl = rawSiteUrl && !isIgnoredSiteUrl(rawSiteUrl) ? normalizeSiteOrigin(rawSiteUrl) : "";
    if (siteUrl === null) {
      throw new AdminInputError(
        `L'URL du site « ${rawSiteUrl} » n'est pas valide. Exemple attendu : https://mdkimmobilier.com`
      );
    }

    const input: SiteSettings = {
      siteName: getValue(formData, "siteName"),
      siteUrl,
      siteDescription: getValue(formData, "siteDescription"),
      siteKeywords: getJsonValue<string[]>(formData, "siteKeywords", []),
      defaultOgImage: getValue(formData, "defaultOgImage"),
      logoUrl: getValue(formData, "logoUrl"),
      logoAlt: getValue(formData, "logoAlt"),
      contactEmail: getValue(formData, "contactEmail"),
      contactPhone: getValue(formData, "contactPhone"),
      whatsappNumber: getValue(formData, "whatsappNumber"),
      companyAddress: getValue(formData, "companyAddress"),
      currencyCode,
      currencyLocale,
      copyrightText: getValue(formData, "copyrightText"),
      defaultSeoTitle: getValue(formData, "defaultSeoTitle"),
      defaultSeoDescription: getValue(formData, "defaultSeoDescription"),
    };

    await updateSiteSettings(input);
    await translateAfterResponse("site-settings", "1", input as unknown as Record<string, unknown>);
    revalidateSite();
    return withSavedParam("/admin/settings");
  });
}

export async function savePageContentAction(formData: FormData): Promise<AdminSaveResult> {
  return runAdminSave(async () => {
    const pageKey = getValue(formData, "pageKey") as PageKey;
    const content = parsePageContent(pageKey, formData);

    const record: PageRecord<PageKey> = {
      pageKey,
      title: getValue(formData, "title"),
      seoTitle: getOptionalValue(formData, "seoTitle"),
      seoDescription: getOptionalValue(formData, "seoDescription"),
      ogImageUrl: getOptionalValue(formData, "ogImageUrl"),
      content,
      updatedAt: new Date().toISOString(),
    };

    await updatePageContent(record);
    await translateAfterResponse("page-content", pageKey, record as unknown as Record<string, unknown>);
    revalidateSite();
    return withSavedParam(`/admin/content/${pageKey}`);
  });
}

async function loadEntityForTranslation(
  entityType: TranslatableEntityType,
  entityId: string
): Promise<unknown> {
  switch (entityType) {
    case "property":
      return getPropertyById(Number(entityId));
    case "agent":
      return getAgentById(Number(entityId));
    case "transaction-type":
      return (await getTransactionTypes({ includeInactive: true })).find(
        (item: TransactionType) => item.id === Number(entityId)
      );
    case "property-type":
      return (await getPropertyTypes({ includeInactive: true })).find(
        (item: PropertyType) => item.id === Number(entityId)
      );
    case "page-content":
      return getPageContent(entityId as PageKey);
    case "site-settings":
      return getSiteSettings();
    case "navigation-settings":
      return getNavigationSettings();
    case "footer-settings":
      return getFooterSettings();
    default:
      return null;
  }
}

// Forces a fresh translation for one entity (the admin "Re-traduire" button). Returns the
// outcome instead of redirecting, so unsaved edits in the surrounding page are kept.
export async function retranslateEntityAction(entityType: TranslatableEntityType, entityId: string) {
  await requireAdminUser();
  const entity = await loadEntityForTranslation(entityType, entityId);
  if (!entity) {
    return { status: "failed" as const, error: "Contenu introuvable." };
  }
  const result = await syncEntityTranslation(entityType, entityId, entity as Record<string, unknown>, {
    force: true,
  });
  revalidateSite();
  return { status: result.status, error: result.error };
}

// Verifies the Gemini key/model/connection with one tiny translation; surfaces the exact error.
export async function testGeminiAction(): Promise<GeminiTestResult> {
  await requireAdminUser();
  return testGeminiConnection();
}

// Per-entity translation flow (used by the Traductions page): list the pending items
// once, then translate them one at a time so no single request does heavy bulk work.
export async function getPendingTranslationsAction() {
  await requireAdminUser();
  return getPendingEntities();
}

export async function translateOneEntityAction(entityType: TranslatableEntityType, entityId: string) {
  await requireAdminUser();
  const entity = await loadEntityForTranslation(entityType, entityId);
  if (!entity) {
    return { status: "failed" as const, error: "Contenu introuvable." };
  }
  const result = await syncEntityTranslation(entityType, entityId, entity as Record<string, unknown>, {
    force: true,
  });
  return { status: result.status, error: result.error };
}

export async function revalidatePublicSiteAction() {
  await requireAdminUser();
  revalidateSite();
}

function parsePageContent<TPageKey extends PageKey>(
  pageKey: TPageKey,
  formData: FormData
): PageContentMap[TPageKey] {
  switch (pageKey) {
    case "home":
      return {
        hero: {
          eyebrow: getValue(formData, "heroEyebrow"),
          title: getValue(formData, "heroTitle"),
          highlight: getValue(formData, "heroHighlight"),
          description: getValue(formData, "heroDescription"),
          backgroundImage: getValue(formData, "heroBackgroundImage"),
        },
        about: {
          eyebrow: getValue(formData, "aboutEyebrow"),
          title: getValue(formData, "aboutTitle"),
          descriptionPrimary: getValue(formData, "aboutDescriptionPrimary"),
          descriptionSecondary: getValue(formData, "aboutDescriptionSecondary"),
          images: getJsonValue<string[]>(formData, "aboutImages", []),
          features: getJsonValue<string[]>(formData, "aboutFeatures", []),
          ctaLabel: getValue(formData, "aboutCtaLabel"),
          ctaHref: getValue(formData, "aboutCtaHref"),
        },
        featured: {
          eyebrow: getValue(formData, "featuredEyebrow"),
          title: getValue(formData, "featuredTitle"),
          ctaLabel: getValue(formData, "featuredCtaLabel"),
          ctaHref: getValue(formData, "featuredCtaHref"),
          // A negative value used to reach SQL as "LIMIT -1" and break the home page.
          limit: Math.min(24, Math.max(1, Math.round(getNumberValue(formData, "featuredLimit") ?? 6))),
        },
        testimonials: {
          eyebrow: getValue(formData, "testimonialsEyebrow"),
          title: getValue(formData, "testimonialsTitle"),
          description: getValue(formData, "testimonialsDescription"),
          stats: getJsonValue(formData, "testimonialStats", []),
          items: getJsonValue(formData, "testimonialItems", []),
        },
        cta: {
          eyebrow: getValue(formData, "ctaEyebrow"),
          title: getValue(formData, "ctaTitle"),
          description: getValue(formData, "ctaDescription"),
          backgroundImage: getValue(formData, "ctaBackgroundImage"),
          primaryLabel: getValue(formData, "ctaPrimaryLabel"),
          primaryHref: getValue(formData, "ctaPrimaryHref"),
          secondaryLabel: getValue(formData, "ctaSecondaryLabel"),
          secondaryHref: getValue(formData, "ctaSecondaryHref"),
        },
        contact: {
          eyebrow: getValue(formData, "contactEyebrow"),
          title: getValue(formData, "contactTitle"),
          formTitle: getValue(formData, "contactFormTitle"),
          offices: getJsonValue(formData, "contactOffices", []).map(
            (office: { name?: string; lines?: string }) => ({
              name: office.name ?? "",
              lines: (office.lines ?? "")
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean),
            })
          ),
        },
      } as unknown as PageContentMap[TPageKey];
    case "buy":
      return {
        hero: {
          eyebrow: getValue(formData, "heroEyebrow"),
          title: getValue(formData, "heroTitle"),
          highlight: getValue(formData, "heroHighlight"),
          description: getValue(formData, "heroDescription"),
          backgroundImage: getValue(formData, "heroBackgroundImage"),
        },
        categorySection: {
          eyebrow: getValue(formData, "categoryEyebrow"),
          title: getValue(formData, "categoryTitle"),
          description: getValue(formData, "categoryDescription"),
        },
        stats: getJsonValue(formData, "stats", []),
        whyBuy: {
          eyebrow: getValue(formData, "whyEyebrow"),
          title: getValue(formData, "whyTitle"),
          description: getValue(formData, "whyDescription"),
          image: getValue(formData, "whyImage"),
          items: getJsonValue(formData, "whyItems", []),
        },
        listing: {
          eyebrow: getValue(formData, "listingEyebrow"),
          title: getValue(formData, "listingTitle"),
          description: getValue(formData, "listingDescription"),
        },
      } as unknown as PageContentMap[TPageKey];
    case "rent":
      return {
        hero: {
          eyebrow: getValue(formData, "heroEyebrow"),
          title: getValue(formData, "heroTitle"),
          highlight: getValue(formData, "heroHighlight"),
          description: getValue(formData, "heroDescription"),
          backgroundImage: getValue(formData, "heroBackgroundImage"),
        },
        categorySection: {
          eyebrow: getValue(formData, "categoryEyebrow"),
          title: getValue(formData, "categoryTitle"),
          description: getValue(formData, "categoryDescription"),
        },
        benefits: {
          eyebrow: getValue(formData, "benefitsEyebrow"),
          title: getValue(formData, "benefitsTitle"),
          items: getJsonValue(formData, "benefitItems", []),
        },
        listing: {
          eyebrow: getValue(formData, "listingEyebrow"),
          title: getValue(formData, "listingTitle"),
          description: getValue(formData, "listingDescription"),
        },
      } as unknown as PageContentMap[TPageKey];
    case "daily-rent":
      return {
        hero: {
          eyebrow: getValue(formData, "heroEyebrow"),
          title: getValue(formData, "heroTitle"),
          highlight: getValue(formData, "heroHighlight"),
          description: getValue(formData, "heroDescription"),
          backgroundImage: getValue(formData, "heroBackgroundImage"),
        },
        categorySection: {
          eyebrow: getValue(formData, "categoryEyebrow"),
          title: getValue(formData, "categoryTitle"),
          description: getValue(formData, "categoryDescription"),
        },
        services: {
          eyebrow: getValue(formData, "servicesEyebrow"),
          title: getValue(formData, "servicesTitle"),
          description: getValue(formData, "servicesDescription"),
          images: getJsonValue(formData, "servicesImages", []),
          points: getJsonValue(formData, "servicesPoints", []),
        },
        useCases: {
          eyebrow: getValue(formData, "useCasesEyebrow"),
          title: getValue(formData, "useCasesTitle"),
          items: getJsonValue(formData, "useCaseItems", []),
        },
        listing: {
          eyebrow: getValue(formData, "listingEyebrow"),
          title: getValue(formData, "listingTitle"),
          description: getValue(formData, "listingDescription"),
        },
      } as unknown as PageContentMap[TPageKey];
    case "about":
      return {
        hero: {
          eyebrow: getValue(formData, "heroEyebrow"),
          title: getValue(formData, "heroTitle"),
          highlight: getValue(formData, "heroHighlight"),
          description: getValue(formData, "heroDescription"),
          backgroundImage: getValue(formData, "heroBackgroundImage"),
        },
        story: {
          eyebrow: getValue(formData, "storyEyebrow"),
          title: getValue(formData, "storyTitle"),
          descriptionPrimary: getValue(formData, "storyDescriptionPrimary"),
          descriptionSecondary: getValue(formData, "storyDescriptionSecondary"),
          image: getValue(formData, "storyImage"),
          features: getJsonValue(formData, "storyFeatures", []),
        },
        values: {
          eyebrow: getValue(formData, "valuesEyebrow"),
          title: getValue(formData, "valuesTitle"),
          items: getJsonValue(formData, "valueItems", []),
        },
      } as unknown as PageContentMap[TPageKey];
    case "contact":
      return {
        hero: {
          eyebrow: getValue(formData, "heroEyebrow"),
          title: getValue(formData, "heroTitle"),
          highlight: getValue(formData, "heroHighlight"),
          description: getValue(formData, "heroDescription"),
          backgroundImage: getValue(formData, "heroBackgroundImage"),
        },
        intro: {
          eyebrow: getValue(formData, "introEyebrow"),
          title: getValue(formData, "introTitle"),
          description: getValue(formData, "introDescription"),
        },
        offices: getJsonValue(formData, "offices", []).map(
          (office: { name?: string; lines?: string }) => ({
            name: office.name ?? "",
            lines: (office.lines ?? "")
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean),
          })
        ),
        form: {
          title: getValue(formData, "formTitle"),
          submitLabel: getValue(formData, "submitLabel"),
        },
      } as unknown as PageContentMap[TPageKey];
    default:
      return getSeedPage(pageKey);
  }
}
