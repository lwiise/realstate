import { cache } from "react";
import { unstable_cache } from "next/cache";
import type {
  Agent,
  FooterSettings,
  Inquiry,
  MediaAsset,
  NavigationSettings,
  PageKey,
  PageRecord,
  Property,
  PropertyFilters,
  PropertyType,
  SiteSettings,
  TransactionType,
  TranslationMeta,
  TranslationPayload,
  TranslationStatus,
} from "@/lib/cms-types";
import * as localCms from "@/lib/cms-local";
import * as remoteCms from "@/lib/cms-remote";
import { isRemoteDatabaseConfigured } from "@/lib/remote-db";

// Shared cache tag for all public CMS reads. revalidateSite() (in app/admin/actions.ts)
// calls revalidateTag(CMS_CACHE_TAG) after every write so edits appear immediately,
// while the revalidate window below caps staleness if a revalidation is ever missed.
export const CMS_CACHE_TAG = "cms";
const CMS_CACHE_OPTIONS: { revalidate: number; tags: string[] } = {
  revalidate: 3600,
  tags: [CMS_CACHE_TAG],
};

function useRemoteCms() {
  return isRemoteDatabaseConfigured();
}

// With a remote database configured, a failed read must throw. It used to fall back to
// the local seed database, which shows visitors DEMO listings and prices — and
// unstable_cache then kept that fake data for up to an hour. A thrown error is never
// cached, so the next request simply retries (and an already-cached page stays served).
async function readWithFallback<T>(
  remoteReader: () => Promise<T>,
  localReader: () => T | Promise<T>
) {
  if (!useRemoteCms()) {
    // On Netlify the local SQLite file can only be the demo seed. Public pages are now
    // prerendered at build time, so a build without DATABASE_URL would publish fake
    // listings and prices: fail the deploy instead (the previous version stays online).
    if (process.env.NETLIFY) {
      throw new Error(
        "DATABASE_URL is missing in this Netlify build/function. In Netlify > Site configuration > Environment variables, make DATABASE_URL available to Builds and Functions."
      );
    }
    return localReader();
  }

  return remoteReader();
}

/**
 * A public CMS read: cached across requests (tag "cms", refreshed by every admin save)
 * and deduplicated within one render — the layout, navbar, footer, page and metadata all
 * ask for the site settings, and unstable_cache alone ran one query per caller on a miss.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function cachedRead<T extends (...args: any[]) => Promise<any>>(read: T, key: string): T {
  return cache(unstable_cache(read, [key], CMS_CACHE_OPTIONS));
}

/**
 * Listing pages only need what a card shows. Dropping descriptions, galleries, agents and
 * their English text keeps each cached list ~5x smaller (it used to be ~700 KB per
 * filter combination) and makes every listing page lighter.
 */
function toListingCard(property: Property): Property {
  const en = property.translationEn ?? {};
  return {
    ...property,
    shortDescription: "",
    longDescription: "",
    features: [],
    images: property.images.slice(0, 1),
    video: null,
    agent: null,
    seoTitle: null,
    seoDescription: null,
    translationEn: {
      title: en.title,
      transactionType: en.transactionType,
      propertyType: en.propertyType,
      priceSuffix: en.priceSuffix,
    },
  };
}

async function writeWithProvider<T>(
  remoteWriter: () => Promise<T>,
  localWriter: () => T | Promise<T>
) {
  if (useRemoteCms()) {
    return remoteWriter();
  }

  return Promise.resolve(localWriter());
}

export const getSiteSettings = cachedRead(
  () => readWithFallback(() => remoteCms.getSiteSettingsRemote(), () => localCms.getSiteSettings()),
  "cms:getSiteSettings"
);

export async function updateSiteSettings(input: SiteSettings) {
  return writeWithProvider(
    () => remoteCms.updateSiteSettingsRemote(input),
    () => localCms.updateSiteSettings(input)
  );
}

export const getNavigationSettings = cachedRead(
  () => readWithFallback(() => remoteCms.getNavigationSettingsRemote(), () => localCms.getNavigationSettings()),
  "cms:getNavigationSettings"
);

export async function updateNavigationSettings(input: NavigationSettings) {
  return writeWithProvider(
    () => remoteCms.updateNavigationSettingsRemote(input),
    () => localCms.updateNavigationSettings(input)
  );
}

export const getFooterSettings = cachedRead(
  () => readWithFallback(() => remoteCms.getFooterSettingsRemote(), () => localCms.getFooterSettings()),
  "cms:getFooterSettings"
);

export async function updateFooterSettings(input: FooterSettings) {
  return writeWithProvider(
    () => remoteCms.updateFooterSettingsRemote(input),
    () => localCms.updateFooterSettings(input)
  );
}

// unstable_cache can't carry the generic through, so cache a non-generic version
// and re-expose the original generic signature via a thin typed wrapper.
const getPageContentCached = cachedRead(
  (pageKey: PageKey) =>
    readWithFallback(() => remoteCms.getPageContentRemote(pageKey), () => localCms.getPageContent(pageKey)),
  "cms:getPageContent"
);

export function getPageContent<TPageKey extends PageKey>(pageKey: TPageKey) {
  return getPageContentCached(pageKey) as unknown as Promise<PageRecord<TPageKey>>;
}

export async function updatePageContent<TPageKey extends PageKey>(input: PageRecord<TPageKey>) {
  return writeWithProvider(
    () => remoteCms.updatePageContentRemote(input),
    () => localCms.updatePageContent(input)
  );
}

export async function upsertContentTranslation(
  entityType: string,
  entityId: string | number,
  locale: "en",
  payload: TranslationPayload,
  meta?: { sourceHash?: string | null; status?: TranslationStatus | null }
) {
  return writeWithProvider(
    () => remoteCms.upsertContentTranslationRemote(entityType, entityId, locale, payload, meta),
    () => localCms.upsertContentTranslation(entityType, entityId, locale, payload, meta)
  );
}

// Reads translation status/hash for change detection and the admin badge.
// Intentionally NOT cached (unstable_cache) so the admin always sees fresh status.
export async function getTranslationMeta(
  entityType: string,
  entityId: string | number
): Promise<TranslationMeta> {
  return readWithFallback(
    () => remoteCms.getTranslationMetaRemote(entityType, entityId),
    () => localCms.getTranslationMeta(entityType, entityId)
  );
}

const getTransactionTypesCached = cachedRead(
  (includeInactive: boolean) =>
    readWithFallback(
      () => remoteCms.getTransactionTypesRemote({ includeInactive }),
      () => localCms.getTransactionTypes({ includeInactive })
    ),
  "cms:getTransactionTypes"
);

export function getTransactionTypes(options?: { includeInactive?: boolean }) {
  return getTransactionTypesCached(Boolean(options?.includeInactive));
}

// Resolved from the cached list (it used to run its own query per lookup).
export async function findTransactionType(value?: string | null) {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  return (await getTransactionTypes({ includeInactive: true })).find(
    (item) =>
      item.slug.toLowerCase() === normalized ||
      item.label.toLowerCase() === normalized ||
      item.routePath.replace("/", "").toLowerCase() === normalized
  );
}

export async function upsertTransactionType(input: Omit<TransactionType, "id"> & { id?: number }) {
  return writeWithProvider(
    () => remoteCms.upsertTransactionTypeRemote(input),
    () => localCms.upsertTransactionType(input)
  );
}

export async function deleteTransactionType(id: number) {
  return writeWithProvider(
    () => remoteCms.deleteTransactionTypeRemote(id),
    () => localCms.deleteTransactionType(id)
  );
}

const getPropertyTypesCached = cachedRead(
  (includeInactive: boolean) =>
    readWithFallback(
      () => remoteCms.getPropertyTypesRemote({ includeInactive }),
      () => localCms.getPropertyTypes({ includeInactive })
    ),
  "cms:getPropertyTypes"
);

export function getPropertyTypes(options?: { includeInactive?: boolean }) {
  return getPropertyTypesCached(Boolean(options?.includeInactive));
}

// Resolved from the cached list (it used to run its own query per lookup).
export async function findPropertyType(value?: string | string[] | null) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  return (await getPropertyTypes({ includeInactive: true })).find(
    (item) => item.slug.toLowerCase() === normalized || item.label.toLowerCase() === normalized
  );
}

export async function upsertPropertyType(input: Omit<PropertyType, "id"> & { id?: number }) {
  return writeWithProvider(
    () => remoteCms.upsertPropertyTypeRemote(input),
    () => localCms.upsertPropertyType(input)
  );
}

export async function deletePropertyType(id: number) {
  return writeWithProvider(
    () => remoteCms.deletePropertyTypeRemote(id),
    () => localCms.deletePropertyType(id)
  );
}

export const getAgents = cachedRead(
  (options?: { includeUnpublished?: boolean }) =>
    readWithFallback(() => remoteCms.getAgentsRemote(options), () => localCms.getAgents(options)),
  "cms:getAgents"
);

export const getAgentById = cachedRead(
  (id: number) => readWithFallback(() => remoteCms.getAgentByIdRemote(id), () => localCms.getAgentById(id)),
  "cms:getAgentById"
);

export async function upsertAgent(
  input: Omit<Agent, "id" | "createdAt" | "updatedAt"> & { id?: number }
) {
  return writeWithProvider(
    () => remoteCms.upsertAgentRemote(input),
    () => localCms.upsertAgent(input)
  );
}

export async function deleteAgent(id: number) {
  return writeWithProvider(
    () => remoteCms.deleteAgentRemote(id),
    () => localCms.deleteAgent(id)
  );
}

/** Published listings as card data (see toListingCard) — for listing pages and the sitemap. */
export const getProperties = cachedRead(
  async (filters: PropertyFilters = {}) =>
    (
      await readWithFallback(
        () => remoteCms.getPropertiesRemote(filters),
        () => localCms.getProperties(filters)
      )
    ).map(toListingCard),
  "cms:getProperties"
);

export const getPropertyBySlug = cachedRead(
  (slug: string) => readWithFallback(() => remoteCms.getPropertyBySlugRemote(slug), () => localCms.getPropertyBySlug(slug)),
  "cms:getPropertyBySlug"
);

export const getPropertyById = cachedRead(
  (id: number) => readWithFallback(() => remoteCms.getPropertyByIdRemote(id), () => localCms.getPropertyById(id)),
  "cms:getPropertyById"
);

export const getFeaturedProperties = cachedRead(
  async (limit: number = 6) =>
    (
      await readWithFallback(
        () => remoteCms.getFeaturedPropertiesRemote(limit),
        () => localCms.getFeaturedProperties(limit)
      )
    ).map(toListingCard),
  "cms:getFeaturedProperties"
);

export const getSimilarProperties = cachedRead(
  async (currentId: number, transactionTypeSlug: string, propertyTypeSlug: string, limit: number = 4) =>
    (
      await readWithFallback(
        () => remoteCms.getSimilarPropertiesRemote(currentId, transactionTypeSlug, propertyTypeSlug, limit),
        () => localCms.getSimilarProperties(currentId, transactionTypeSlug, propertyTypeSlug, limit)
      )
    ).map(toListingCard),
  "cms:getSimilarProperties"
);

export const getPropertyCities = cachedRead(
  (filters?: Pick<PropertyFilters, "transactionSlug" | "propertyTypeSlug">) =>
    readWithFallback(() => remoteCms.getPropertyCitiesRemote(filters), () => localCms.getPropertyCities(filters)),
  "cms:getPropertyCities"
);

// Counts are cached as plain objects (a Map isn't serializable by unstable_cache; they
// used to be uncached, i.e. a database query on every listing page view).
export const getPropertyCountByType = cachedRead(
  async (transactionSlug?: string): Promise<Record<string, number>> =>
    Object.fromEntries(
      await readWithFallback(
        () => remoteCms.getPropertyCountByTypeRemote(transactionSlug),
        () => localCms.getPropertyCountByType(transactionSlug)
      )
    ),
  "cms:getPropertyCountByType"
);

export const getPropertyCountsByTransaction = cachedRead(
  async (): Promise<Record<string, number>> =>
    Object.fromEntries(
      await readWithFallback(
        () => remoteCms.getPropertyCountsByTransactionRemote(),
        () => localCms.getPropertyCountsByTransaction()
      )
    ),
  "cms:getPropertyCountsByTransaction"
);

export async function upsertProperty(
  input: Omit<
    Property,
    | "id"
    | "transactionType"
    | "propertyType"
    | "transactionTypeSlug"
    | "propertyTypeSlug"
    | "createdAt"
    | "updatedAt"
    | "agent"
  > & { id?: number }
) {
  return writeWithProvider(
    () => remoteCms.upsertPropertyRemote(input),
    () => localCms.upsertProperty(input)
  );
}

export async function deleteProperty(id: number) {
  return writeWithProvider(
    () => remoteCms.deletePropertyRemote(id),
    () => localCms.deleteProperty(id)
  );
}

export async function getMediaAssets() {
  return readWithFallback(
    () => remoteCms.getMediaAssetsRemote(),
    () => localCms.getMediaAssets()
  );
}

export async function createMediaAsset(input: Omit<MediaAsset, "id" | "createdAt">) {
  return writeWithProvider(
    () => remoteCms.createMediaAssetRemote({ ...input, altText: input.altText ?? null }),
    () => localCms.createMediaAsset(input)
  );
}

export async function updateMediaAsset(id: number, input: Pick<MediaAsset, "title" | "altText">) {
  return writeWithProvider(
    () => remoteCms.updateMediaAssetRemote(id, input),
    () => localCms.updateMediaAsset(id, input)
  );
}

export async function createInquiry(input: Omit<Inquiry, "id" | "createdAt">) {
  return writeWithProvider(
    () => remoteCms.createInquiryRemote(input),
    () => localCms.createInquiry(input)
  );
}

export async function getInquiries() {
  return readWithFallback(
    () => remoteCms.getInquiriesRemote(),
    () => localCms.getInquiries()
  );
}

export async function getDashboardStats() {
  return readWithFallback(
    () => remoteCms.getDashboardStatsRemote(),
    () => localCms.getDashboardStats()
  );
}
