// =============================================================================
// Translation orchestrator — the ONE place that decides what/when to translate.
// SERVER-ONLY (imports the DB layer + Gemini client). Reused by:
//   - admin save actions (app/admin/actions.ts)
//   - the "Re-translate" admin button (retranslateEntityAction)
//   - the backfill CLI (scripts/translate-backfill.ts)
//
// Flow per entity: build the French source payload (only translatable fields) ->
// hash it -> if unchanged & already translated, skip -> otherwise call Gemini,
// merge the result back over the French source (URLs/slugs/IDs always kept from
// French), and store it with status + hash. Never throws: on any failure the
// French content is left intact and the row is flagged for a later retry.
// =============================================================================

import { createHash } from "node:crypto";
import type { PageKey, TranslationMeta, TranslationPayload, TranslationStatus } from "@/lib/cms-types";
import { skipKeys } from "@/lib/auto-translate";
import { isGeminiConfigured, translateJsonFrToEn } from "@/lib/gemini-translate";
import * as localCms from "@/lib/cms-local";
import * as remoteCms from "@/lib/cms-remote";
import * as adminCms from "@/lib/admin-cms";
import { isRemoteDatabaseConfigured } from "@/lib/remote-db";

// Translation reads/writes go straight to the active DB provider (no unstable_cache
// layer), so this module also works in the standalone backfill script (outside Next.js).
async function readTranslationMeta(entityType: string, entityId: string | number): Promise<TranslationMeta> {
  // async so any (even synchronous) provider error becomes a catchable rejection.
  if (isRemoteDatabaseConfigured()) {
    return remoteCms.getTranslationMetaRemote(entityType, entityId);
  }
  return localCms.getTranslationMeta(entityType, entityId);
}

/** Lookup over every entity's translation meta, loaded with ONE query (bulk admin tools). */
async function readAllTranslationMeta(): Promise<(entityType: string, entityId: string | number) => TranslationMeta | null> {
  if (isRemoteDatabaseConfigured()) {
    const all = await remoteCms.getAllTranslationMetaRemote();
    return (entityType, entityId) => all.get(`${entityType}:${String(entityId)}`) ?? null;
  }
  return (entityType, entityId) => localCms.getTranslationMeta(entityType, entityId);
}

async function writeTranslation(
  entityType: string,
  entityId: string | number,
  payload: TranslationPayload,
  meta: { sourceHash?: string | null; status?: TranslationStatus | null }
) {
  if (isRemoteDatabaseConfigured()) {
    await remoteCms.upsertContentTranslationRemote(entityType, entityId, "en", payload, meta);
  } else {
    localCms.upsertContentTranslation(entityType, entityId, "en", payload, meta);
  }
}

export type TranslatableEntityType =
  | "property"
  | "agent"
  | "transaction-type"
  | "property-type"
  | "page-content"
  | "site-settings"
  | "navigation-settings"
  | "footer-settings";

/**
 * Extracts the translatable fields of an entity in the exact shape the read path
 * (lib/i18n-content.ts) expects from `translationEn`. French values, untranslated.
 */
function buildSourcePayload(
  entityType: TranslatableEntityType,
  entity: Record<string, unknown>
): TranslationPayload {
  switch (entityType) {
    case "property":
      // Neighbourhood and address are place names ("Californie", "Malabata"): they are
      // never sent to the model, so they can't come back "translated" (e.g. "California").
      return {
        title: entity.title,
        shortDescription: entity.shortDescription,
        longDescription: entity.longDescription,
        features: entity.features,
        seoTitle: entity.seoTitle,
        seoDescription: entity.seoDescription,
      };
    case "agent":
      return {
        role: entity.role,
        bio: entity.bio,
        seoTitle: entity.seoTitle,
        seoDescription: entity.seoDescription,
      };
    case "transaction-type":
      return {
        label: entity.label,
        description: entity.description,
        navLabel: entity.navLabel,
        priceSuffix: entity.priceSuffix,
      };
    case "property-type":
      return { label: entity.label, description: entity.description };
    case "site-settings":
      return {
        siteDescription: entity.siteDescription,
        siteKeywords: entity.siteKeywords,
        copyrightText: entity.copyrightText,
        defaultSeoTitle: entity.defaultSeoTitle,
        defaultSeoDescription: entity.defaultSeoDescription,
      };
    case "navigation-settings":
      return { logoAlt: entity.logoAlt, links: entity.links };
    case "footer-settings":
      return {
        brandText: entity.brandText,
        quickLinks: entity.quickLinks,
        propertyLinks: entity.propertyLinks,
        legalLinks: entity.legalLinks,
      };
    case "page-content":
      return {
        title: entity.title,
        seoTitle: entity.seoTitle,
        seoDescription: entity.seoDescription,
        content: entity.content,
      };
  }
}

/** Deterministic hash of the French source, used to detect real content changes. */
function computeSourceHash(payload: TranslationPayload): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

/**
 * Flattens the translatable LEAF strings of a payload to a flat { "<path>": "<french>" }
 * map (e.g. "content.hero.title", "features.0", "content.testimonials.items.0.quote").
 * Sending a one-level object — instead of a deep nested one — makes it far easier for the
 * model to return syntactically valid JSON. skipKeys values and non-strings are omitted.
 */
function flattenTranslatable(source: TranslationPayload): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (value: unknown, path: string, key?: string) => {
    if (typeof value === "string") {
      if (!skipKeys.has(key ?? "") && value.trim().length > 0) out[path] = value;
      return;
    }
    if (Array.isArray(value)) {
      if (skipKeys.has(key ?? "")) return;
      value.forEach((item, index) => walk(item, `${path}.${index}`, key));
      return;
    }
    if (value && typeof value === "object") {
      for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) {
        walk(childValue, path ? `${path}.${childKey}` : childKey, childKey);
      }
    }
    // numbers, booleans, null -> omitted
  };
  walk(source, "");
  return out;
}

/**
 * The numbers in a text, normalized so "1 500 000" == "1,500,000" and "120,5" == "120.5".
 * Used to reject a translation that changed a figure (a converted surface, a different
 * room count, a rounded price...).
 */
function numberSignature(text: string) {
  return (text.replace(/(\d)[\s\u00a0\u202f.,](?=\d{3}(?!\d))/g, "$1").match(/\d+(?:[.,]\d+)?/g) ?? [])
    .map((value) => value.replace(",", "."))
    .sort()
    .join("|");
}

/**
 * Rebuilds the original nested structure, replacing each translatable leaf with the English
 * value from the flat map (matched by the same path) when present & non-empty; otherwise
 * keeps the French source. skipKeys / numbers / booleans always come from the source — so
 * URLs, slugs, emails, phones and IDs are guaranteed to be exactly the originals.
 */
function applyFlatTranslations(
  value: unknown,
  flat: Record<string, unknown>,
  path = "",
  key?: string
): unknown {
  if (typeof value === "string") {
    if (skipKeys.has(key ?? "")) return value;
    const translated = flat[path];
    return typeof translated === "string" &&
      translated.trim().length > 0 &&
      numberSignature(translated) === numberSignature(value)
      ? translated
      : value;
  }
  if (Array.isArray(value)) {
    if (skipKeys.has(key ?? "")) return value;
    return value.map((item, index) => applyFlatTranslations(item, flat, `${path}.${index}`, key));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) {
      out[childKey] = applyFlatTranslations(childValue, flat, path ? `${path}.${childKey}` : childKey, childKey);
    }
    return out;
  }
  return value; // numbers, booleans, null
}

async function safeUpsert(
  entityType: TranslatableEntityType,
  entityId: string | number,
  payload: TranslationPayload,
  meta: { sourceHash: string; status: TranslationStatus }
) {
  try {
    await writeTranslation(entityType, entityId, payload, meta);
  } catch (error) {
    console.error(`[translation] Failed to store translation meta for ${entityType}#${entityId}:`, error);
  }
}

/**
 * English payload to keep while a new translation is pending or after one failed. An
 * up-to-date translation is always kept. An outdated one is kept for site texts, but
 * dropped for listings: their facts must never be shown out of date, so the English
 * page falls back to the current French until the new translation is stored.
 */
function payloadToKeep(
  entityType: TranslatableEntityType,
  existing: TranslationMeta | null,
  sourceHash: string
): TranslationPayload {
  if (!existing?.payload) return {};
  const upToDate = existing.status === "translated" && existing.sourceHash === sourceHash;
  return upToDate || entityType !== "property" ? existing.payload : {};
}

// Big entities (a whole page) are split and translated in parallel: each request stays
// small and fast, so the total fits in the serverless time limit.
const MAX_CHUNK_CHARS = 2500;

function chunkFlatMap(flat: Record<string, string>) {
  const chunks: Array<Record<string, string>> = [];
  let current: Record<string, string> = {};
  let size = 0;
  for (const [key, value] of Object.entries(flat)) {
    const entrySize = key.length + value.length;
    if (size > 0 && size + entrySize > MAX_CHUNK_CHARS) {
      chunks.push(current);
      current = {};
      size = 0;
    }
    current[key] = value;
    size += entrySize;
  }
  if (size > 0) chunks.push(current);
  return chunks;
}

async function translateFlatMap(flat: Record<string, string>) {
  const results = await Promise.allSettled(chunkFlatMap(flat).map((chunk) => translateJsonFrToEn(chunk)));
  const translated: Record<string, unknown> = {};
  let firstError: unknown = null;
  for (const result of results) {
    if (result.status === "fulfilled") Object.assign(translated, result.value);
    else firstError ??= result.reason;
  }
  return { translated, error: firstError };
}

export interface SyncResult {
  status: TranslationStatus;
  skipped: boolean;
  error?: string;
}

/**
 * Two quick saves start two background translations; the older one can finish last.
 * Each save stores its French hash right away (markTranslationPending), so if the stored
 * hash changed to another text while the AI call was running, this result is outdated:
 * returns the newer meta so the caller drops its result instead of overwriting it.
 */
async function findNewerSource(
  entityType: TranslatableEntityType,
  entityId: string | number,
  sourceHash: string,
  existing: TranslationMeta | null
): Promise<TranslationMeta | null> {
  const latest = await readTranslationMeta(entityType, entityId).catch(() => null);
  const changed =
    Boolean(latest?.sourceHash) && latest?.sourceHash !== sourceHash && latest?.sourceHash !== existing?.sourceHash;
  return changed ? latest : null;
}

/**
 * Fast step for admin saves: tells whether the English version must be regenerated and,
 * if so, flags it "needs_translation" immediately (with the payload rules above), so the
 * admin badge and the English pages are right while the slow AI call runs after the
 * response. Never throws.
 */
export async function markTranslationPending(
  entityType: TranslatableEntityType,
  entityId: string | number,
  entity: Record<string, unknown>
): Promise<boolean> {
  try {
    const sourceHash = computeSourceHash(buildSourcePayload(entityType, entity));
    const existing = await readTranslationMeta(entityType, entityId).catch(() => null);
    if (existing?.status === "translated" && existing.sourceHash === sourceHash) {
      return false;
    }
    if (existing?.status !== "needs_translation" || existing.sourceHash !== sourceHash) {
      await safeUpsert(entityType, entityId, payloadToKeep(entityType, existing, sourceHash), {
        sourceHash,
        status: "needs_translation",
      });
    }
    return true;
  } catch {
    return true;
  }
}

/**
 * Generate + store the English translation for one entity. Idempotent and safe to
 * call repeatedly — skips when the French source is unchanged and already translated
 * (unless `force` is set). NEVER throws.
 */
export async function syncEntityTranslation(
  entityType: TranslatableEntityType,
  entityId: string | number,
  entity: Record<string, unknown>,
  options?: { force?: boolean }
): Promise<SyncResult> {
  let sourceHash = "";
  let existing: TranslationMeta | null = null;
  try {
    const source = buildSourcePayload(entityType, entity);
    sourceHash = computeSourceHash(source);
    existing = await readTranslationMeta(entityType, entityId).catch(() => null);

    if (!options?.force && existing?.status === "translated" && existing.sourceHash === sourceHash) {
      return { status: "translated", skipped: true };
    }

    // No API key (e.g. local dev / not configured): flag for a later retry.
    if (!isGeminiConfigured()) {
      await safeUpsert(entityType, entityId, payloadToKeep(entityType, existing, sourceHash), {
        sourceHash,
        status: "needs_translation",
      });
      return {
        status: "needs_translation",
        skipped: false,
        error: "Traduction automatique indisponible : la clé API de traduction (google_api) n'est pas configurée.",
      };
    }

    const { translated, error } = await translateFlatMap(flattenTranslatable(source));
    const newer = await findNewerSource(entityType, entityId, sourceHash, existing);
    if (newer) {
      return {
        status: newer.status ?? "needs_translation",
        skipped: true,
        error: "Le contenu a été modifié entre-temps : sa nouvelle version est en cours de traduction.",
      };
    }

    const merged = applyFlatTranslations(source, translated) as TranslationPayload;
    if (error) {
      // Some parts failed: keep what was translated (the rest shows the French) and flag
      // the entity so the admin can retry it.
      await safeUpsert(entityType, entityId, Object.keys(translated).length > 0 ? merged : payloadToKeep(entityType, existing, sourceHash), {
        sourceHash,
        status: "failed",
      });
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[translation] Translation partly failed for ${entityType}#${entityId}:`, message);
      return { status: "failed", skipped: false, error: message };
    }

    await writeTranslation(entityType, entityId, merged, {
      sourceHash,
      status: "translated",
    });
    return { status: "translated", skipped: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[translation] Translation failed for ${entityType}#${entityId}:`, message);
    if (sourceHash && !(await findNewerSource(entityType, entityId, sourceHash, existing))) {
      await safeUpsert(entityType, entityId, payloadToKeep(entityType, existing, sourceHash), {
        sourceHash,
        status: "failed",
      });
    }
    return { status: "failed", skipped: false, error: message };
  }
}

// ---- Bulk helpers: used by the admin "Translate everything" tool ------------

const ALL_PAGE_KEYS: PageKey[] = ["home", "buy", "rent", "daily-rent", "about", "contact"];

export interface TranslatableEntityRef {
  entityType: TranslatableEntityType;
  entityId: string | number;
  entity: Record<string, unknown>;
  label: string;
}

/** Enumerates every translatable entity (including drafts / unpublished / inactive). */
export async function listTranslatableEntities(): Promise<TranslatableEntityRef[]> {
  const refs: TranslatableEntityRef[] = [];
  const [site, navigation, footer] = await Promise.all([
    adminCms.getSiteSettings(),
    adminCms.getNavigationSettings(),
    adminCms.getFooterSettings(),
  ]);
  refs.push({ entityType: "site-settings", entityId: "1", entity: site as unknown as Record<string, unknown>, label: "Paramètres du site" });
  refs.push({ entityType: "navigation-settings", entityId: "1", entity: navigation as unknown as Record<string, unknown>, label: "Navigation" });
  refs.push({ entityType: "footer-settings", entityId: "1", entity: footer as unknown as Record<string, unknown>, label: "Pied de page" });

  for (const key of ALL_PAGE_KEYS) {
    const page = await adminCms.getPageContent(key);
    refs.push({ entityType: "page-content", entityId: key, entity: page as unknown as Record<string, unknown>, label: `Page : ${key}` });
  }
  for (const type of await adminCms.getTransactionTypes({ includeInactive: true })) {
    refs.push({ entityType: "transaction-type", entityId: type.id, entity: type as unknown as Record<string, unknown>, label: `Transaction : ${type.label}` });
  }
  for (const type of await adminCms.getPropertyTypes({ includeInactive: true })) {
    refs.push({ entityType: "property-type", entityId: type.id, entity: type as unknown as Record<string, unknown>, label: `Type : ${type.label}` });
  }
  for (const agent of await adminCms.getAgents({ includeUnpublished: true })) {
    refs.push({ entityType: "agent", entityId: agent.id, entity: agent as unknown as Record<string, unknown>, label: `Agent : ${agent.name}` });
  }
  for (const property of await adminCms.getProperties({}, { includeDrafts: true })) {
    refs.push({ entityType: "property", entityId: property.id, entity: property as unknown as Record<string, unknown>, label: `Bien : ${property.title}` });
  }
  return refs;
}

export interface TranslationOverview {
  total: number;
  translated: number;
  pending: number;
  failed: number;
  geminiConfigured: boolean;
}

/** Read-only status summary for the admin Translations page. */
export async function getTranslationOverview(): Promise<TranslationOverview> {
  let entities: TranslatableEntityRef[];
  try {
    entities = await listTranslatableEntities();
  } catch (error) {
    console.warn("[translation] getTranslationOverview: failed to list entities:", error);
    return { total: 0, translated: 0, pending: 0, failed: 0, geminiConfigured: isGeminiConfigured() };
  }
  let translated = 0;
  let pending = 0;
  let failed = 0;
  const lookup = await readAllTranslationMeta().catch(() => () => null);
  for (const ref of entities) {
    const meta = lookup(ref.entityType, ref.entityId);
    if (meta?.status === "translated") translated += 1;
    else if (meta?.status === "failed") failed += 1;
    else pending += 1;
  }
  return { total: entities.length, translated, pending, failed, geminiConfigured: isGeminiConfigured() };
}

export interface PendingEntityRef {
  entityType: TranslatableEntityType;
  entityId: string;
  label: string;
}

/**
 * Lists the entities that still need translation (status !== "translated"), as lightweight
 * refs. The admin tool calls this ONCE, then translates each ref via its own small request —
 * so no single serverless request has to load everything + translate in bulk (avoids timeouts).
 */
export async function getPendingEntities(): Promise<PendingEntityRef[]> {
  try {
    const [entities, lookup] = await Promise.all([listTranslatableEntities(), readAllTranslationMeta()]);
    const checked = entities.map((ref) => ({
      ref,
      translated: lookup(ref.entityType, ref.entityId)?.status === "translated",
    }));
    return checked
      .filter((entry) => !entry.translated)
      .map((entry) => ({
        entityType: entry.ref.entityType,
        entityId: String(entry.ref.entityId),
        label: entry.ref.label,
      }));
  } catch (error) {
    console.warn("[translation] getPendingEntities failed:", error);
    return [];
  }
}

export interface TranslateBatchResult {
  geminiConfigured: boolean;
  translatedNow: number;
  failed: number;
  remaining: number;
  error?: string;
}

/**
 * Translates up to `limit` not-yet-translated entities in parallel. Kept small so a
 * single request stays within serverless time limits — call repeatedly until remaining === 0.
 * Surfaces the first real error (e.g. the exact Gemini API message) so the admin can act on it.
 */
export async function translatePendingBatch(limit = 6): Promise<TranslateBatchResult> {
  if (!isGeminiConfigured()) {
    return {
      geminiConfigured: false,
      translatedNow: 0,
      failed: 0,
      remaining: 0,
      error: "Aucune clé API Gemini détectée (variable google_api).",
    };
  }

  try {
    const [entities, lookup] = await Promise.all([listTranslatableEntities(), readAllTranslationMeta()]);
    const statuses = entities.map((ref) => ({
      ref,
      translated: lookup(ref.entityType, ref.entityId)?.status === "translated",
    }));
    const pending = statuses.filter((entry) => !entry.translated).map((entry) => entry.ref);
    const batch = pending.slice(0, limit);

    let translatedNow = 0;
    let failed = 0;
    let firstError: string | undefined;
    await Promise.all(
      batch.map(async (ref) => {
        const result = await syncEntityTranslation(ref.entityType, ref.entityId, ref.entity, { force: true });
        if (result.status === "translated") {
          translatedNow += 1;
        } else {
          failed += 1;
          if (!firstError && result.error) firstError = result.error;
        }
      })
    );

    return {
      geminiConfigured: true,
      translatedNow,
      failed,
      remaining: Math.max(0, pending.length - translatedNow),
      error: firstError,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[translation] translatePendingBatch failed:", message);
    return { geminiConfigured: true, translatedNow: 0, failed: 0, remaining: 0, error: message };
  }
}
