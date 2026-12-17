import { Pool, type QueryResultRow } from "pg";
import { AREA_DRIFT_TOLERANCE } from "@/lib/area";
import {
  getSeedMediaUrls,
  getSeedPage,
  seedAgents,
  seedFooter,
  seedNavigation,
  seedProperties,
  seedPropertyTypes,
  seedSiteSettings,
  seedTransactionTypes,
} from "@/lib/seed-data";
import {
  translateAgentToEnglish,
  translateFooterToEnglish,
  translateNavigationToEnglish,
  translatePageRecordToEnglish,
  translatePropertyToEnglish,
  translatePropertyTypeToEnglish,
  translateSiteSettingsToEnglish,
  translateTransactionTypeToEnglish,
} from "@/lib/auto-translate";
import type { PageKey, PageRecord, Property } from "@/lib/cms-types";

declare global {
  // eslint-disable-next-line no-var
  var __cmsRemotePool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __cmsRemoteInitPromise: Promise<void> | undefined;
}

const RETRYABLE_REMOTE_ERROR_CODES = new Set([
  "08000",
  "08001",
  "08003",
  "08006",
  "53300",
  "57P01",
  "57P02",
  "57P03",
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
]);

function now() {
  return new Date().toISOString();
}

function toJson(value: unknown) {
  return JSON.stringify(value ?? null);
}

export function isRemoteDatabaseConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

function isServerlessRuntime() {
  return Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL);
}

function getRemoteErrorCode(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error) {
    return String((error as { code?: unknown }).code ?? "");
  }

  return "";
}

function getRemoteErrorMessage(error: unknown) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return "";
}

function isRetryableRemoteError(error: unknown) {
  const code = getRemoteErrorCode(error);

  if (RETRYABLE_REMOTE_ERROR_CODES.has(code)) {
    return true;
  }

  const message = getRemoteErrorMessage(error);
  return /connection terminated unexpectedly|connection ended unexpectedly|server closed the connection unexpectedly|client has encountered a connection error and is not queryable/i.test(
    message
  );
}

// Failures that happen before a statement reaches the server: safe to retry any query.
const CONNECT_ERROR_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "53300", "57P03", "08001", "08004"]);

function isConnectError(error: unknown) {
  return CONNECT_ERROR_CODES.has(getRemoteErrorCode(error));
}

// A plain INSERT may already have been committed when the connection dropped; running
// it again would create a duplicate (e.g. the same listing twice). Upserts and
// UPDATE/DELETE/SELECT give the same result when repeated.
function isIdempotentStatement(text: string) {
  return !/^\s*INSERT\b/i.test(text) || /\bON\s+CONFLICT\b/i.test(text);
}

// Retries once on a dropped connection. The pool is NOT ended here: pg already discards
// a broken client, and ending the shared pool used to fail every other query of the same
// request that was waiting for a connection.
async function runWithRemoteRetry<T>(operation: () => Promise<T>, statement: string) {
  try {
    return await operation();
  } catch (error) {
    const retryable = isIdempotentStatement(statement) ? isRetryableRemoteError(error) : isConnectError(error);
    if (!retryable) {
      throw error;
    }

    console.warn(`[cms] Remote database query failed, retrying once. ${getRemoteErrorMessage(error)}`);
    return operation();
  }
}

function getRemoteDatabaseUrl() {
  const url = process.env.DATABASE_URL;

  if (!url) {
    throw new Error("DATABASE_URL is required for remote CMS storage.");
  }

  return url;
}

export function getRemotePool() {
  if (globalThis.__cmsRemotePool) {
    return globalThis.__cmsRemotePool;
  }

  const connectionString = getRemoteDatabaseUrl();
  const isLocalhost = /localhost|127\.0\.0\.1/.test(connectionString);
  const serverlessRuntime = isServerlessRuntime();

  const pool = new Pool({
    connectionString,
    // A few connections per function instance so a page's independent reads run in
    // parallel instead of queueing behind each other.
    max: serverlessRuntime ? 3 : 5,
    // Keep connections between requests of a warm instance (reconnecting costs several
    // round trips with TLS); TCP keep-alive probes after 10 s idle detect connections
    // dropped while the function was frozen (the OS default waits 2 hours).
    idleTimeoutMillis: 30_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    // Give up on an unreachable database well within the hosting time limit (Netlify: 10 s).
    connectionTimeoutMillis: 5_000,
    allowExitOnIdle: serverlessRuntime,
    ssl: isLocalhost ? false : { rejectUnauthorized: false },
  });

  pool.on("error", (error) => {
    console.error(`[cms] Remote pool error. ${getRemoteErrorMessage(error)}`);
    globalThis.__cmsRemotePool = undefined;
    globalThis.__cmsRemoteInitPromise = undefined;
  });

  globalThis.__cmsRemotePool = pool;
  return pool;
}

const REMOTE_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS admin_users (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_sessions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS media_assets (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    original_name TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    url TEXT NOT NULL UNIQUE,
    alt_text TEXT,
    created_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS agents (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    photo_url TEXT,
    bio TEXT,
    whatsapp TEXT,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    seo_title TEXT,
    seo_description TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS transaction_types (
    id SERIAL PRIMARY KEY,
    label TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT,
    image_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    route_path TEXT NOT NULL,
    nav_label TEXT,
    price_suffix TEXT,
    show_in_navigation BOOLEAN NOT NULL DEFAULT TRUE,
    seo_title TEXT,
    seo_description TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS property_types (
    id SERIAL PRIMARY KEY,
    label TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT,
    image_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    seo_title TEXT,
    seo_description TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS properties (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    transaction_type_id INTEGER NOT NULL REFERENCES transaction_types(id) ON DELETE RESTRICT,
    property_type_id INTEGER NOT NULL REFERENCES property_types(id) ON DELETE RESTRICT,
    status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
    featured BOOLEAN NOT NULL DEFAULT FALSE,
    is_unavailable BOOLEAN NOT NULL DEFAULT FALSE,
    city TEXT NOT NULL,
    neighborhood TEXT NOT NULL,
    full_address TEXT,
    price DOUBLE PRECISION NOT NULL,
    price_mode TEXT NOT NULL CHECK (price_mode IN ('sale', 'monthly', 'daily', 'custom')),
    price_suffix TEXT,
    short_description TEXT NOT NULL,
    long_description TEXT NOT NULL,
    bedrooms INTEGER,
    bathrooms INTEGER,
    area DOUBLE PRECISION,
    area_unit TEXT NOT NULL DEFAULT 'sqft',
    amenities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    gallery_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    cover_image_url TEXT,
    video_url TEXT,
    virtual_tour_url TEXT,
    agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL,
    seo_title TEXT,
    seo_description TEXT,
    og_image_url TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS site_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    site_name TEXT NOT NULL,
    site_url TEXT NOT NULL,
    site_description TEXT NOT NULL,
    site_keywords_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    default_og_image TEXT NOT NULL,
    logo_url TEXT NOT NULL,
    logo_alt TEXT NOT NULL,
    contact_email TEXT NOT NULL,
    contact_phone TEXT NOT NULL,
    whatsapp_number TEXT NOT NULL,
    company_address TEXT NOT NULL,
    currency_code TEXT NOT NULL DEFAULT 'USD',
    currency_locale TEXT NOT NULL DEFAULT 'en-US',
    copyright_text TEXT NOT NULL,
    default_seo_title TEXT NOT NULL,
    default_seo_description TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS navigation_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    logo_url TEXT NOT NULL,
    logo_alt TEXT NOT NULL,
    links_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS footer_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    brand_text TEXT NOT NULL,
    quick_links_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    property_links_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    social_links_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    legal_links_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS page_contents (
    id SERIAL PRIMARY KEY,
    page_key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    seo_title TEXT,
    seo_description TEXT,
    og_image_url TEXT,
    content_json JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS inquiries (
    id SERIAL PRIMARY KEY,
    property_id INTEGER REFERENCES properties(id) ON DELETE SET NULL,
    property_title TEXT,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT NOT NULL,
    message TEXT NOT NULL,
    source_page TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS content_translations (
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    locale TEXT NOT NULL,
    data_json JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (entity_type, entity_id, locale)
  );
`;

// Optional translation-tracking columns (source_hash detects French changes; status is
// translated | needs_translation | failed). Applied SEPARATELY and best-effort: if a DB
// role can't ALTER (or any other failure), it must NEVER break the core schema or reads —
// the app simply degrades to "needs_translation" until the columns exist.
const TRANSLATION_COLUMN_MIGRATIONS = [
  "ALTER TABLE content_translations ADD COLUMN IF NOT EXISTS source_hash TEXT",
  "ALTER TABLE content_translations ADD COLUMN IF NOT EXISTS status TEXT",
];

// Property availability flag (sold/rented). Best-effort like the translation columns:
// a failure here must never break the core schema or reads.
const PROPERTY_COLUMN_MIGRATIONS = [
  "ALTER TABLE properties ADD COLUMN IF NOT EXISTS is_unavailable BOOLEAN NOT NULL DEFAULT FALSE",
];

async function migrateRemoteDatabase() {
  const pool = getRemotePool();
  await pool.query(REMOTE_SCHEMA_SQL);
  for (const sql of [...TRANSLATION_COLUMN_MIGRATIONS, ...PROPERTY_COLUMN_MIGRATIONS]) {
    try {
      await pool.query(sql);
    } catch (error) {
      console.warn(
        "[remote-db] Skipped column migration:",
        error instanceof Error ? error.message : error
      );
    }
  }
}

async function insertRemoteContentTranslation(
  client: { query: (text: string, values?: unknown[]) => Promise<unknown> },
  entityType: string,
  entityId: string | number,
  payload: Record<string, unknown>,
  timestamp: string
) {
  await client.query(
    `
      INSERT INTO content_translations (
        entity_type, entity_id, locale, data_json, updated_at
      ) VALUES (
        $1, $2, 'en', $3::jsonb, $4
      )
      ON CONFLICT (entity_type, entity_id, locale)
      DO UPDATE SET data_json = EXCLUDED.data_json, updated_at = EXCLUDED.updated_at
    `,
    [entityType, String(entityId), toJson(payload), timestamp]
  );
}

async function seedRemoteDatabase() {
  const pool = getRemotePool();
  const pageCountResult = await pool.query<{ count: string }>(
    "SELECT COUNT(*)::text as count FROM page_contents"
  );

  if (Number(pageCountResult.rows[0]?.count ?? 0) > 0) {
    return;
  }

  const client = await pool.connect();
  const timestamp = now();

  try {
    await client.query("BEGIN");

    await client.query(
      `
        INSERT INTO site_settings (
          id, site_name, site_url, site_description, site_keywords_json, default_og_image,
          logo_url, logo_alt, contact_email, contact_phone, whatsapp_number, company_address,
          currency_code, currency_locale, copyright_text, default_seo_title,
          default_seo_description, updated_at
        ) VALUES (
          1, $1, $2, $3, $4::jsonb, $5,
          $6, $7, $8, $9, $10, $11,
          $12, $13, $14, $15,
          $16, $17
        )
      `,
      [
        seedSiteSettings.siteName,
        seedSiteSettings.siteUrl,
        seedSiteSettings.siteDescription,
        toJson(seedSiteSettings.siteKeywords),
        seedSiteSettings.defaultOgImage,
        seedSiteSettings.logoUrl,
        seedSiteSettings.logoAlt,
        seedSiteSettings.contactEmail,
        seedSiteSettings.contactPhone,
        seedSiteSettings.whatsappNumber,
        seedSiteSettings.companyAddress,
        seedSiteSettings.currencyCode,
        seedSiteSettings.currencyLocale,
        seedSiteSettings.copyrightText,
        seedSiteSettings.defaultSeoTitle,
        seedSiteSettings.defaultSeoDescription,
        timestamp,
      ]
    );
    await insertRemoteContentTranslation(
      client,
      "site-settings",
      "1",
      translateSiteSettingsToEnglish(seedSiteSettings),
      timestamp
    );

    await client.query(
      `
        INSERT INTO navigation_settings (id, logo_url, logo_alt, links_json, updated_at)
        VALUES (1, $1, $2, $3::jsonb, $4)
      `,
      [
        seedNavigation.logoUrl,
        seedNavigation.logoAlt,
        toJson(seedNavigation.links),
        timestamp,
      ]
    );
    await insertRemoteContentTranslation(
      client,
      "navigation-settings",
      "1",
      translateNavigationToEnglish(seedNavigation),
      timestamp
    );

    await client.query(
      `
        INSERT INTO footer_settings (
          id, brand_text, quick_links_json, property_links_json, social_links_json, legal_links_json, updated_at
        ) VALUES (
          1, $1, $2::jsonb, $3::jsonb, $4::jsonb, $5::jsonb, $6
        )
      `,
      [
        seedFooter.brandText,
        toJson(seedFooter.quickLinks),
        toJson(seedFooter.propertyLinks),
        toJson(seedFooter.socialLinks),
        toJson(seedFooter.legalLinks),
        timestamp,
      ]
    );
    await insertRemoteContentTranslation(
      client,
      "footer-settings",
      "1",
      translateFooterToEnglish(seedFooter),
      timestamp
    );

    for (const item of seedTransactionTypes) {
      const result = await client.query<{ id: number }>(
        `
          INSERT INTO transaction_types (
            label, slug, description, image_url, is_active, sort_order, route_path,
            nav_label, price_suffix, show_in_navigation, seo_title, seo_description,
            created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7,
            $8, $9, $10, $11, $12,
            $13, $14
          )
          RETURNING id
        `,
        [
          item.label,
          item.slug,
          item.description ?? null,
          item.imageUrl ?? null,
          item.isActive,
          item.sortOrder,
          item.routePath,
          item.navLabel ?? null,
          item.priceSuffix ?? null,
          item.showInNavigation,
          null,
          null,
          timestamp,
          timestamp,
        ]
      );
      await insertRemoteContentTranslation(
        client,
        "transaction-type",
        result.rows[0].id,
        translateTransactionTypeToEnglish(item),
        timestamp
      );
    }

    for (const item of seedPropertyTypes) {
      const result = await client.query<{ id: number }>(
        `
          INSERT INTO property_types (
            label, slug, description, image_url, is_active, sort_order, seo_title, seo_description, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10
          )
          RETURNING id
        `,
        [
          item.label,
          item.slug,
          item.description ?? null,
          item.imageUrl ?? null,
          item.isActive,
          item.sortOrder,
          null,
          null,
          timestamp,
          timestamp,
        ]
      );
      await insertRemoteContentTranslation(
        client,
        "property-type",
        result.rows[0].id,
        translatePropertyTypeToEnglish(item),
        timestamp
      );
    }

    for (const agent of seedAgents) {
      const result = await client.query<{ id: number }>(
        `
          INSERT INTO agents (
            name, slug, role, phone, email, photo_url, bio, whatsapp, is_published,
            sort_order, seo_title, seo_description, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9,
            $10, $11, $12, $13, $14
          )
          RETURNING id
        `,
        [
          agent.name,
          agent.slug,
          agent.role,
          agent.phone,
          agent.email,
          agent.photoUrl ?? null,
          agent.bio ?? null,
          agent.whatsapp ?? null,
          agent.isPublished,
          agent.sortOrder,
          agent.seoTitle ?? null,
          agent.seoDescription ?? null,
          timestamp,
          timestamp,
        ]
      );
      await insertRemoteContentTranslation(
        client,
        "agent",
        result.rows[0].id,
        translateAgentToEnglish(agent),
        timestamp
      );
    }

    const transactionRows = await client.query<{ id: number; slug: string }>(
      "SELECT id, slug FROM transaction_types"
    );
    const transactionMap = new Map(transactionRows.rows.map((row) => [row.slug, row.id]));

    const propertyTypeRows = await client.query<{ id: number; slug: string }>(
      "SELECT id, slug FROM property_types"
    );
    const propertyTypeMap = new Map(propertyTypeRows.rows.map((row) => [row.slug, row.id]));

    const agentRows = await client.query<{ id: number; email: string }>("SELECT id, email FROM agents");
    const agentMap = new Map(agentRows.rows.map((row) => [row.email, row.id]));

    for (const property of seedProperties) {
      const transactionTypeId = transactionMap.get(property.transactionSlug);
      const propertyTypeId = propertyTypeMap.get(property.propertyTypeSlug);

      if (!transactionTypeId || !propertyTypeId) {
        throw new Error(`Missing taxonomy for seed property ${property.slug}`);
      }

      const result = await client.query<{ id: number }>(
        `
          INSERT INTO properties (
            title, slug, transaction_type_id, property_type_id, status, featured, city,
            neighborhood, full_address, price, price_mode, price_suffix, short_description,
            long_description, bedrooms, bathrooms, area, area_unit, amenities_json, gallery_json,
            cover_image_url, video_url, virtual_tour_url, agent_id, seo_title, seo_description,
            og_image_url, sort_order, published_at, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7,
            $8, $9, $10, $11, $12, $13,
            $14, $15, $16, $17, $18, $19::jsonb, $20::jsonb,
            $21, $22, $23, $24, $25, $26,
            $27, $28, $29, $30, $31
          )
          RETURNING id
        `,
        [
          property.title,
          property.slug,
          transactionTypeId,
          propertyTypeId,
          property.status,
          property.featured,
          property.city,
          property.neighborhood,
          property.fullAddress ?? null,
          property.price,
          property.priceMode,
          property.priceSuffix ?? null,
          property.shortDescription,
          property.longDescription,
          property.bedrooms ?? null,
          property.bathrooms ?? null,
          property.area ?? null,
          property.areaUnit,
          toJson(property.features),
          toJson(property.images),
          property.coverImage ?? property.images[0] ?? null,
          property.video ?? null,
          property.virtualTourUrl ?? null,
          property.agentEmail ? agentMap.get(property.agentEmail) ?? null : null,
          property.seoTitle ?? null,
          property.seoDescription ?? null,
          property.ogImage ?? property.coverImage ?? property.images[0] ?? null,
          property.sortOrder,
          property.status === "published" ? timestamp : null,
          timestamp,
          timestamp,
        ]
      );
      await insertRemoteContentTranslation(
        client,
        "property",
        result.rows[0].id,
        translatePropertyToEnglish(property as unknown as Property),
        timestamp
      );
    }

    for (const pageKey of ["home", "buy", "rent", "daily-rent", "about", "contact"] as const) {
      const page = getSeedPage(pageKey);
      const record: PageRecord<PageKey> = {
        pageKey,
        title:
          pageKey === "home"
            ? "Accueil"
            : pageKey === "buy"
              ? "Acheter"
              : pageKey === "rent"
                ? "Louer"
            : pageKey === "daily-rent"
              ? "Location journaliere"
              : pageKey === "about"
                ? "A propos"
                : "Contact",
        seoTitle: seedSiteSettings.defaultSeoTitle,
        seoDescription: seedSiteSettings.defaultSeoDescription,
        ogImageUrl: "hero" in page ? page.hero.backgroundImage : seedSiteSettings.defaultOgImage,
        content: page,
        updatedAt: timestamp,
      };
      await client.query(
        `
          INSERT INTO page_contents (
            page_key, title, seo_title, seo_description, og_image_url, content_json, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6::jsonb, $7
          )
        `,
        [
          record.pageKey,
          record.title,
          record.seoTitle,
          record.seoDescription,
          record.ogImageUrl,
          toJson(record.content),
          timestamp,
        ]
      );
      await insertRemoteContentTranslation(
        client,
        "page-content",
        pageKey,
        translatePageRecordToEnglish(record),
        timestamp
      );
    }

    for (const url of getSeedMediaUrls()) {
      const originalName = url.split("/").pop() || "asset";
      await client.query(
        `
          INSERT INTO media_assets (
            title, original_name, filename, mime_type, url, alt_text, created_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7
          )
          ON CONFLICT (url) DO NOTHING
        `,
        [originalName, originalName, originalName, "image/jpeg", url, null, timestamp]
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// One read-only round trip that tells whether the schema (including the later column
// additions) is already in place. Running the DDL on every cold start was costly: each
// ALTER TABLE takes an exclusive lock on its table even when the column already exists,
// stalling visitors' queries behind it.
async function isRemoteSchemaCurrent() {
  try {
    const result = await getRemotePool().query<{ current: boolean }>(`
      SELECT (
        to_regclass('page_contents') IS NOT NULL
        AND to_regclass('content_translations') IS NOT NULL
        AND (
          SELECT COUNT(*) FROM information_schema.columns
          WHERE table_schema = ANY(current_schemas(false))
            AND (
              (table_name = 'properties' AND column_name = 'is_unavailable')
              OR (table_name = 'content_translations' AND column_name IN ('source_hash', 'status'))
            )
        ) = 3
      ) AS current
    `);
    return Boolean(result.rows[0]?.current);
  } catch {
    return false;
  }
}

// Fixes surfaces saved as 191.99 instead of 192 (see lib/area.ts) directly in the database,
// so old listings are corrected everywhere. Runs in parallel with the schema check, and
// matches no rows once applied.
async function repairAccidentalAreaDecimals() {
  try {
    await getRemotePool().query(
      `UPDATE properties SET area = round(area::numeric)
       WHERE area IS NOT NULL
         AND area::numeric <> round(area::numeric)
         AND abs(area::numeric - round(area::numeric)) <= $1`,
      [AREA_DRIFT_TOLERANCE]
    );
  } catch (error) {
    console.warn(`[cms] Could not repair surface decimals. ${getRemoteErrorMessage(error)}`);
  }
}

const ASSIGN_ONLY_AGENT_FIX = "2026-12-assign-only-agent-to-listings";

// One-time fix (December 2026): some listings were saved with "Aucun agent assigné", so
// their page showed no agent card. The agency has a single agent, so those listings get
// that agent, once: a row in data_fixes records that it ran and which listings changed
// (to undo it if needed), and listings saved later without an agent are left as they are.
// Does nothing unless there is exactly one agent.
async function assignOnlyAgentToListingsOnce() {
  let client;
  try {
    client = await getRemotePool().connect();
    await client.query("BEGIN");
    await client.query(`
      CREATE TABLE IF NOT EXISTS data_fixes (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        details JSONB
      )
    `);
    // Claims the fix: another server starting at the same time waits here, then skips it.
    const claimed = await client.query(
      "INSERT INTO data_fixes (name) VALUES ($1) ON CONFLICT (name) DO NOTHING RETURNING name",
      [ASSIGN_ONLY_AGENT_FIX]
    );
    const agents = await client.query<{ id: number }>("SELECT id FROM agents ORDER BY id");
    if (claimed.rowCount === 0 || agents.rows.length !== 1) {
      await client.query("ROLLBACK");
      return;
    }
    const agentId = agents.rows[0].id;
    const updated = await client.query<{ id: number }>(
      "UPDATE properties SET agent_id = $1 WHERE agent_id IS NULL RETURNING id",
      [agentId]
    );
    await client.query("UPDATE data_fixes SET details = $2 WHERE name = $1", [
      ASSIGN_ONLY_AGENT_FIX,
      JSON.stringify({ agentId, propertyIds: updated.rows.map((row) => row.id) }),
    ]);
    await client.query("COMMIT");
  } catch (error) {
    await client?.query("ROLLBACK").catch(() => undefined);
    console.warn(`[cms] Could not assign the agent to listings without one. ${getRemoteErrorMessage(error)}`);
  } finally {
    client?.release();
  }
}

export async function ensureRemoteCms() {
  if (!isRemoteDatabaseConfigured()) {
    return;
  }

  if (!globalThis.__cmsRemoteInitPromise) {
    globalThis.__cmsRemoteInitPromise = (async () => {
      try {
        const [schemaCurrent] = await Promise.all([
          isRemoteSchemaCurrent(),
          repairAccidentalAreaDecimals(),
          assignOnlyAgentToListingsOnce(),
        ]);
        if (schemaCurrent) {
          return;
        }
        await migrateRemoteDatabase();
        await seedRemoteDatabase();
      } catch (error) {
        globalThis.__cmsRemoteInitPromise = undefined;
        throw error;
      }
    })();
  }

  await globalThis.__cmsRemoteInitPromise;
}

export async function queryRemoteRows<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values?: unknown[]
) {
  return runWithRemoteRetry(async () => {
    await ensureRemoteCms();
    const pool = getRemotePool();
    const result = await pool.query<T>(text, values);
    return result.rows;
  }, text);
}

export async function queryRemoteRow<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values?: unknown[]
) {
  const rows = await queryRemoteRows<T>(text, values);
  return rows[0];
}

export async function executeRemote(text: string, values?: unknown[]) {
  return runWithRemoteRetry(async () => {
    await ensureRemoteCms();
    const pool = getRemotePool();
    return pool.query(text, values);
  }, text);
}
