import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { getMediaPublicOrigin, headR2Object, isR2Configured, putR2Object } from "@/lib/r2";
import { getRemotePool, isRemoteDatabaseConfigured, queryRemoteRows, executeRemote } from "@/lib/remote-db";

// One-time move of photos and videos from Supabase Storage to Cloudflare R2.
//
// 1. Inventory: every Supabase file link found in the database, plus every file in the
//    bucket (when the storage schema is readable), is listed in media_migration_files.
// 2. Copy: files are copied in small batches (Netlify stops a request after 10 s), and
//    each copy is checked byte-for-byte by size before it counts as done.
// 3. Swap: only once every linked file is copied, all links are rewritten in one
//    transaction. Each changed value is saved first in media_migration_link_backup, so
//    Undo can put it back.
// Nothing is ever deleted from Supabase here.

const FILES_TABLE = "media_migration_files";
const BACKUP_TABLE = "media_migration_link_backup";
// Never rewritten: the migration's own tables, visitors' messages and admin accounts.
const EXCLUDED_TABLES = new Set([FILES_TABLE, BACKUP_TABLE, "inquiries", "admin_sessions", "admin_users"]);
const BATCH_TIME_BUDGET_MS = 4_000;
const BATCH_MAX_FILES = 24;
const BATCH_CONCURRENCY = 4;
// Any Supabase Storage link, including forms other than the public one (reported, not moved).
const SUPABASE_STORAGE_NEEDLE = ".supabase.co/storage/v1/";

type LinkColumn = { table: string; column: string; type: "text" | "json" | "jsonb"; pk: string[] };

export type MediaMigrationStatus = {
  ready: boolean;
  problems: string[];
  sourcePrefix: string;
  targetOrigin: string;
  bucketListed: boolean;
  files: {
    total: number;
    copied: number;
    missing: number;
    failed: number;
    bytes: number;
    copiedBytes: number;
    linkedPending: number;
  };
  errors: { key: string; error: string }[];
  links: { supabase: number; items: number; otherSupabase: number; r2: number };
  lastSwap: { runId: string; items: number; at: string } | null;
};

export type CopyBatchResult = { copiedNow: number; failedNow: number; remaining: number };

function quoteIdent(name: string) {
  return `"${name.replace(/"/g, '""')}"`;
}

function quoteLiteral(value: string) {
  return `'${value.replace(/'/g, "''")}'`;
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** "https://<ref>.supabase.co/storage/v1/object/public/<bucket>/" or "" if not configured. */
export function getSupabaseMediaPrefix() {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET || "").trim();
  return base && bucket ? `${base}/storage/v1/object/public/${bucket}/` : "";
}

function getTargetPrefix() {
  const origin = getMediaPublicOrigin();
  return origin ? `${origin}/` : "";
}

function configProblems() {
  const problems: string[] = [];
  if (!isRemoteDatabaseConfigured()) problems.push("La base de données distante (DATABASE_URL) n'est pas configurée.");
  if (!getSupabaseMediaPrefix()) {
    problems.push("NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_STORAGE_BUCKET manque : impossible de savoir où sont les fichiers actuels.");
  }
  if (!isR2Configured()) {
    problems.push(
      "Cloudflare R2 n'est pas configuré. Vérifiez dans Netlify : R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET et MEDIA_PUBLIC_URL, puis redéployez."
    );
  }
  return problems;
}

function assertReady() {
  const problems = configProblems();
  if (problems.length) throw new Error(problems[0]);
}

async function ensureTables() {
  await executeRemote(`
    CREATE TABLE IF NOT EXISTS ${FILES_TABLE} (
      object_key TEXT PRIMARY KEY,
      source_url TEXT NOT NULL,
      source_size BIGINT,
      content_type TEXT,
      referenced BOOLEAN NOT NULL DEFAULT FALSE,
      missing_at_source BOOLEAN NOT NULL DEFAULT FALSE,
      copied_size BIGINT,
      copied_at TIMESTAMPTZ,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS ${BACKUP_TABLE} (
      id BIGSERIAL PRIMARY KEY,
      run_id TEXT NOT NULL,
      table_name TEXT NOT NULL,
      column_name TEXT NOT NULL,
      pk JSONB NOT NULL,
      old_value TEXT NOT NULL,
      new_value TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      restored_at TIMESTAMPTZ,
      restore_note TEXT
    );
  `);
}

/** Text and JSON columns of the site's own tables, with each table's primary key. */
async function getLinkColumns(): Promise<LinkColumn[]> {
  const [columns, keys] = await Promise.all([
    queryRemoteRows<{ table_name: string; column_name: string; data_type: string }>(
      `SELECT c.table_name, c.column_name, c.data_type
         FROM information_schema.columns c
         JOIN information_schema.tables t
           ON t.table_schema = c.table_schema AND t.table_name = c.table_name
        WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
          AND c.data_type IN ('text', 'character varying', 'json', 'jsonb')
        ORDER BY c.table_name, c.ordinal_position`
    ),
    queryRemoteRows<{ table_name: string; column_name: string }>(
      `SELECT tc.table_name, kcu.column_name
         FROM information_schema.table_constraints tc
         JOIN information_schema.key_column_usage kcu
           ON kcu.constraint_name = tc.constraint_name
          AND kcu.table_schema = tc.table_schema
          AND kcu.table_name = tc.table_name
        WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY'
        ORDER BY tc.table_name, kcu.ordinal_position`
    ),
  ]);

  const primaryKeys = new Map<string, string[]>();
  for (const key of keys) {
    primaryKeys.set(key.table_name, [...(primaryKeys.get(key.table_name) ?? []), key.column_name]);
  }

  return columns
    .filter((column) => !EXCLUDED_TABLES.has(column.table_name))
    .map((column) => ({
      table: column.table_name,
      column: column.column_name,
      type: column.data_type === "jsonb" ? "jsonb" : column.data_type === "json" ? "json" : "text",
      pk: primaryKeys.get(column.table_name) ?? [],
    }));
}

type ColumnValue = { column: LinkColumn; v: string };

/** Every value (of any link column) containing one of the needles, in one query. */
async function fetchValuesContaining(columns: LinkColumn[], needles: string[]): Promise<ColumnValue[]> {
  const patterns = needles.filter(Boolean).map((needle) => `%${escapeLike(needle)}%`);
  if (!columns.length || !patterns.length) return [];
  const sql = columns
    .map(
      ({ table, column }, index) =>
        `SELECT ${index} AS i, ${quoteIdent(column)}::text AS v FROM ${quoteIdent(table)}
          WHERE ${quoteIdent(column)}::text LIKE ANY($1::text[])`
    )
    .join(" UNION ALL ");
  const rows = await queryRemoteRows<{ i: number; v: string }>(sql, [patterns]);
  return rows.map((row) => ({ column: columns[Number(row.i)], v: row.v }));
}

function countOccurrences(values: ColumnValue[], needle: string) {
  let occurrences = 0;
  let items = 0;
  for (const { v } of values) {
    const count = v.split(needle).length - 1;
    if (count > 0) {
      items += 1;
      occurrences += count;
    }
  }
  return { occurrences, items };
}

/** Object keys of every Supabase file the database links to. */
function findLinkedKeys(values: ColumnValue[], prefix: string) {
  const keys = new Set<string>();
  const pattern = new RegExp(`${escapeRegExp(prefix)}([^"'\\s\\\\<>()]+)`, "g");
  for (const { v } of values) {
    for (const match of v.matchAll(pattern)) {
      const path = match[1].split(/[?#]/)[0];
      try {
        keys.add(decodeURIComponent(path));
      } catch {
        keys.add(path);
      }
    }
  }
  return keys;
}

function sourceUrlForKey(prefix: string, key: string) {
  return `${prefix}${key.split("/").map(encodeURIComponent).join("/")}`;
}

/** Lists every file to copy: linked from the database, or stored in the bucket. */
async function refreshInventory(values: ColumnValue[], prefix: string) {
  const linked = findLinkedKeys(values, prefix);
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET || "").trim();

  const entries = new Map<string, { size: number | null; type: string | null; referenced: boolean }>();
  for (const key of linked) entries.set(key, { size: null, type: null, referenced: true });

  // Also copy files that nothing links to any more, so nothing is left behind. The storage
  // schema isn't readable on every Supabase setup: the database links are enough then.
  let bucketListed = false;
  try {
    const objects = await queryRemoteRows<{ name: string; size: string | null; mime: string | null }>(
      `SELECT name, metadata->>'size' AS size, metadata->>'mimetype' AS mime
         FROM storage.objects WHERE bucket_id = $1`,
      [bucket]
    );
    bucketListed = true;
    for (const object of objects) {
      if (!object.name || object.name.endsWith(".emptyFolderPlaceholder")) continue;
      const entry = entries.get(object.name);
      entries.set(object.name, {
        size: object.size === null ? null : Number(object.size),
        type: object.mime,
        referenced: entry?.referenced ?? false,
      });
    }
  } catch (error) {
    console.warn("[media-migration] storage.objects is not readable; using database links only.", error);
  }

  const keys = [...entries.keys()];
  if (keys.length) {
    await executeRemote(
      `INSERT INTO ${FILES_TABLE} (object_key, source_url, source_size, content_type, referenced)
       SELECT * FROM unnest($1::text[], $2::text[], $3::bigint[], $4::text[], $5::boolean[])
       ON CONFLICT (object_key) DO UPDATE SET
         source_size = COALESCE(EXCLUDED.source_size, ${FILES_TABLE}.source_size),
         content_type = COALESCE(${FILES_TABLE}.content_type, EXCLUDED.content_type),
         referenced = EXCLUDED.referenced,
         updated_at = now()`,
      [
        keys,
        keys.map((key) => sourceUrlForKey(prefix, key)),
        keys.map((key) => entries.get(key)!.size),
        keys.map((key) => entries.get(key)!.type),
        keys.map((key) => entries.get(key)!.referenced),
      ]
    );
  }
  // A file no longer linked anywhere (and not in the bucket listing) stays in the table
  // but no longer blocks the swap.
  await executeRemote(
    `UPDATE ${FILES_TABLE} SET referenced = FALSE WHERE referenced AND NOT (object_key = ANY($1::text[]))`,
    [[...linked]]
  );

  return { bucketListed };
}

async function readStatus(values: ColumnValue[], prefix: string, bucketListed: boolean): Promise<MediaMigrationStatus> {
  const [counts] = await queryRemoteRows<Record<string, string>>(
    `SELECT count(*) AS total,
            count(*) FILTER (WHERE copied_at IS NOT NULL) AS copied,
            count(*) FILTER (WHERE missing_at_source AND copied_at IS NULL) AS missing,
            count(*) FILTER (WHERE copied_at IS NULL AND NOT missing_at_source AND last_error IS NOT NULL) AS failed,
            COALESCE(sum(source_size), 0) AS bytes,
            COALESCE(sum(copied_size), 0) AS copied_bytes,
            count(*) FILTER (WHERE referenced AND copied_at IS NULL AND NOT missing_at_source) AS linked_pending
       FROM ${FILES_TABLE}`
  );
  const errors = await queryRemoteRows<{ object_key: string; last_error: string }>(
    `SELECT object_key, last_error FROM ${FILES_TABLE}
      WHERE copied_at IS NULL AND last_error IS NOT NULL
      ORDER BY missing_at_source, updated_at DESC LIMIT 10`
  );
  const supabaseLinks = countOccurrences(values, prefix);
  const anySupabaseStorage = countOccurrences(values, SUPABASE_STORAGE_NEEDLE);
  const target = getTargetPrefix();
  const r2Links = target ? countOccurrences(values, target) : { occurrences: 0, items: 0 };
  const [swap] = await queryRemoteRows<{ run_id: string; items: string; at: Date }>(
    `SELECT run_id, count(*) AS items, max(created_at) AS at FROM ${BACKUP_TABLE}
      WHERE restored_at IS NULL GROUP BY run_id ORDER BY max(created_at) DESC LIMIT 1`
  );

  return {
    ready: true,
    problems: [],
    sourcePrefix: prefix,
    targetOrigin: getMediaPublicOrigin(),
    bucketListed,
    files: {
      total: Number(counts.total),
      copied: Number(counts.copied),
      missing: Number(counts.missing),
      failed: Number(counts.failed),
      bytes: Number(counts.bytes),
      copiedBytes: Number(counts.copied_bytes),
      linkedPending: Number(counts.linked_pending),
    },
    errors: errors.map((row) => ({ key: row.object_key, error: row.last_error })),
    links: {
      supabase: supabaseLinks.occurrences,
      items: supabaseLinks.items,
      otherSupabase: Math.max(0, anySupabaseStorage.occurrences - supabaseLinks.occurrences),
      r2: r2Links.occurrences,
    },
    lastSwap: swap ? { runId: swap.run_id, items: Number(swap.items), at: new Date(swap.at).toISOString() } : null,
  };
}

function notReadyStatus(problems: string[]): MediaMigrationStatus {
  return {
    ready: false,
    problems,
    sourcePrefix: getSupabaseMediaPrefix(),
    targetOrigin: getMediaPublicOrigin(),
    bucketListed: false,
    files: { total: 0, copied: 0, missing: 0, failed: 0, bytes: 0, copiedBytes: 0, linkedPending: 0 },
    errors: [],
    links: { supabase: 0, items: 0, otherSupabase: 0, r2: 0 },
    lastSwap: null,
  };
}

/** Re-scans the database and the bucket, then reports where the move stands. */
export async function getMediaMigrationStatus(): Promise<MediaMigrationStatus> {
  const problems = configProblems();
  if (problems.length) return notReadyStatus(problems);

  await ensureTables();
  const prefix = getSupabaseMediaPrefix();
  const columns = await getLinkColumns();
  const values = await fetchValuesContaining(columns, [SUPABASE_STORAGE_NEEDLE, getTargetPrefix()]);
  const { bucketListed } = await refreshInventory(values, prefix);
  return readStatus(values, prefix, bucketListed);
}

function isMissingObjectResponse(status: number, body: string) {
  return status === 404 || (status === 400 && /not_found|not found/i.test(body));
}

async function copyOne(row: { object_key: string; source_url: string; source_size: string | null; content_type: string | null }) {
  try {
    const response = await fetch(row.source_url, { cache: "no-store" });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      if (isMissingObjectResponse(response.status, body)) {
        await executeRemote(
          `UPDATE ${FILES_TABLE} SET missing_at_source = TRUE, last_error = $2, attempts = attempts + 1, updated_at = now()
            WHERE object_key = $1`,
          [row.object_key, "Introuvable sur Supabase (lien déjà cassé)"]
        );
        return false;
      }
      throw new Error(
        response.status === 402
          ? "Supabase bloque les fichiers (quota dépassé)"
          : `Supabase a répondu ${response.status}`
      );
    }

    const body = await response.arrayBuffer();
    const expected = row.source_size === null ? null : Number(row.source_size);
    if (expected !== null && expected !== body.byteLength) {
      throw new Error(`Taille reçue ${body.byteLength} au lieu de ${expected} octets`);
    }

    const contentType = response.headers.get("content-type") || row.content_type || "application/octet-stream";
    const md5 = createHash("md5").update(Buffer.from(body)).digest("hex");
    const etag = await putR2Object(row.object_key, body, contentType);
    // R2's ETag is the MD5 of what it stored: a match proves the content, not just the size.
    if (etag !== md5) {
      throw new Error(`Vérification R2 échouée (empreinte ${etag || "absente"} au lieu de ${md5})`);
    }

    const stored = await headR2Object(row.object_key);
    if (stored !== body.byteLength) {
      throw new Error(`Vérification R2 échouée (${stored ?? "absent"} au lieu de ${body.byteLength} octets)`);
    }

    await executeRemote(
      `UPDATE ${FILES_TABLE}
          SET copied_at = now(), copied_size = $2, source_size = COALESCE(source_size, $2),
              content_type = $3, missing_at_source = FALSE, last_error = NULL,
              attempts = attempts + 1, updated_at = now()
        WHERE object_key = $1`,
      [row.object_key, body.byteLength, contentType]
    );
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await executeRemote(
      `UPDATE ${FILES_TABLE} SET last_error = $2, attempts = attempts + 1, updated_at = now() WHERE object_key = $1`,
      [row.object_key, message.slice(0, 300)]
    );
    return false;
  }
}

/** Copies the next few files, stopping early enough to stay within Netlify's time limit. */
export async function copyNextMediaBatch(): Promise<CopyBatchResult> {
  assertReady();
  await ensureTables();

  const started = Date.now();
  const rows = await queryRemoteRows<{
    object_key: string;
    source_url: string;
    source_size: string | null;
    content_type: string | null;
  }>(
    `SELECT object_key, source_url, source_size, content_type FROM ${FILES_TABLE}
      WHERE copied_at IS NULL AND NOT missing_at_source
      ORDER BY attempts, object_key LIMIT ${BATCH_MAX_FILES}`
  );

  let next = 0;
  let copiedNow = 0;
  let failedNow = 0;
  const worker = async () => {
    while (next < rows.length) {
      if (copiedNow + failedNow > 0 && Date.now() - started > BATCH_TIME_BUDGET_MS) return;
      const row = rows[next++];
      if (await copyOne(row)) copiedNow += 1;
      else failedNow += 1;
    }
  };
  await Promise.all(Array.from({ length: BATCH_CONCURRENCY }, worker));

  const [left] = await queryRemoteRows<{ remaining: string }>(
    `SELECT count(*) AS remaining FROM ${FILES_TABLE} WHERE copied_at IS NULL AND NOT missing_at_source`
  );
  return { copiedNow, failedNow, remaining: Number(left.remaining) };
}

function castFor(type: LinkColumn["type"]) {
  return type === "jsonb" ? "::jsonb" : type === "json" ? "::json" : "";
}

async function withTransaction<T>(run: (client: PoolClient) => Promise<T>) {
  const client = await getRemotePool().connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Rewrites every Supabase file link to the R2 address, in one transaction, after saving
 * each value it changes. Refuses while any linked file isn't copied yet.
 */
export async function swapMediaLinks() {
  assertReady();
  await ensureTables();

  const prefix = getSupabaseMediaPrefix();
  const target = getTargetPrefix();
  const columns = await getLinkColumns();
  const values = await fetchValuesContaining(columns, [prefix]);
  await refreshInventory(values, prefix);

  const [pending] = await queryRemoteRows<{ n: string }>(
    `SELECT count(*) AS n FROM ${FILES_TABLE} WHERE referenced AND copied_at IS NULL AND NOT missing_at_source`
  );
  if (Number(pending.n) > 0) {
    throw new Error(`${pending.n} fichier(s) utilisé(s) sur le site ne sont pas encore copiés. Terminez la copie d'abord.`);
  }

  const runId = new Date().toISOString();
  const like = `%${escapeLike(prefix)}%`;

  // Only the columns that hold links get touched. A few set-based statements per column
  // (not one per row): row-by-row took longer than Netlify allows for one request.
  const matched = new Set(values.map(({ column }) => column));

  const changed = await withTransaction(async (client) => {
    let items = 0;
    for (const column of matched) {
      const col = quoteIdent(column.column);
      const table = quoteIdent(column.table);
      if (!column.pk.length) {
        throw new Error(`La table ${column.table} n'a pas de clé primaire : bascule annulée, rien n'a été modifié.`);
      }

      const locked = await client.query<{ n: string }>(
        `SELECT count(*) AS n FROM (SELECT 1 FROM ${table} WHERE ${col}::text LIKE $1 FOR UPDATE) locked`,
        [like]
      );
      const pkPairs = column.pk.map((key, index) => `$${index + 7}::text, ${quoteIdent(key)}::text`).join(", ");
      const saved = await client.query(
        `INSERT INTO ${BACKUP_TABLE} (run_id, table_name, column_name, pk, old_value, new_value)
         SELECT $1, $2, $3, jsonb_build_object(${pkPairs}), ${col}::text, replace(${col}::text, $4, $5)
           FROM ${table} WHERE ${col}::text LIKE $6`,
        [runId, column.table, column.column, prefix, target, like, ...column.pk]
      );
      const updated = await client.query(
        `UPDATE ${table} SET ${col} = replace(${col}::text, $1, $2)${castFor(column.type)} WHERE ${col}::text LIKE $3`,
        [prefix, target, like]
      );
      const expected = Number(locked.rows[0].n);
      if (saved.rowCount !== expected || updated.rowCount !== expected) {
        throw new Error(
          `${column.table}.${column.column} : ${saved.rowCount} sauvegardé(s), ${updated.rowCount} modifié(s) pour ${expected} attendu(s). Bascule annulée, rien n'a été modifié.`
        );
      }
      items += expected;
    }
    return items;
  });

  return { runId, items: changed };
}

/**
 * Puts back the links saved by the last swap. A value edited since the swap is left as it
 * is (restoring it would undo that edit) and reported.
 */
export async function undoLastMediaSwap() {
  assertReady();
  await ensureTables();

  const [last] = await queryRemoteRows<{ run_id: string }>(
    `SELECT run_id FROM ${BACKUP_TABLE} WHERE restored_at IS NULL ORDER BY created_at DESC LIMIT 1`
  );
  if (!last) throw new Error("Aucune bascule à annuler.");

  const columns = await getLinkColumns();
  const types = new Map(columns.map((column) => [`${column.table}.${column.column}`, column.type]));

  // One statement per (table, column), not one per row, to stay within Netlify's time limit.
  return withTransaction(async (client) => {
    const groups = await client.query<{ table_name: string; column_name: string; keys: string[] }>(
      `SELECT table_name, column_name,
              (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(min(pk::text)::jsonb) AS k) AS keys
         FROM ${BACKUP_TABLE} WHERE run_id = $1 AND restored_at IS NULL
        GROUP BY table_name, column_name`,
      [last.run_id]
    );

    let restored = 0;
    for (const group of groups.rows) {
      const type = types.get(`${group.table_name}.${group.column_name}`) ?? "text";
      const col = quoteIdent(group.column_name);
      const match = group.keys.map((key) => `t.${quoteIdent(key)}::text = b.pk->>${quoteLiteral(key)}`).join(" AND ");
      // Only a value still exactly as the swap left it is put back; one edited since is kept.
      const result = await client.query(
        `WITH put_back AS (
           UPDATE ${quoteIdent(group.table_name)} AS t SET ${col} = b.old_value${castFor(type)}
             FROM ${BACKUP_TABLE} b
            WHERE b.run_id = $1 AND b.table_name = $2 AND b.column_name = $3 AND b.restored_at IS NULL
              AND ${match} AND t.${col}::text = b.new_value
           RETURNING b.id
         )
         UPDATE ${BACKUP_TABLE} SET restored_at = now(), restore_note = 'restored'
          WHERE id IN (SELECT id FROM put_back)`,
        [last.run_id, group.table_name, group.column_name]
      );
      restored += result.rowCount ?? 0;
    }

    const left = await client.query(
      `UPDATE ${BACKUP_TABLE} SET restored_at = now(), restore_note = 'changed since the swap, left as is'
        WHERE run_id = $1 AND restored_at IS NULL`,
      [last.run_id]
    );
    return { restored, skipped: left.rowCount ?? 0 };
  });
}

// --- Read-only views, used to check the move from outside (nothing below writes data). ---

/** Every file in the move, with Supabase's own MD5 (eTag) when the storage schema is readable. */
export async function listMediaMigrationFiles() {
  assertReady();
  await ensureTables();
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET || "").trim();
  const select = `f.object_key, f.source_size, f.copied_size, f.content_type, f.referenced,
                  f.missing_at_source, f.copied_at, f.attempts, f.last_error`;
  try {
    return await queryRemoteRows<Record<string, unknown>>(
      `SELECT ${select}, replace(o.metadata->>'eTag', '"', '') AS source_etag
         FROM ${FILES_TABLE} f
         LEFT JOIN storage.objects o ON o.bucket_id = $1 AND o.name = f.object_key
        ORDER BY f.object_key`,
      [bucket]
    );
  } catch {
    return queryRemoteRows<Record<string, unknown>>(
      `SELECT ${select}, NULL AS source_etag FROM ${FILES_TABLE} f ORDER BY f.object_key`
    );
  }
}

/** Exactly the values the swap would change (table, column, row key, current value). */
export async function previewMediaSwap() {
  assertReady();
  const prefix = getSupabaseMediaPrefix();
  const columns = await getLinkColumns();
  const matched = new Set((await fetchValuesContaining(columns, [prefix])).map(({ column }) => column));
  const like = `%${escapeLike(prefix)}%`;
  const rows: { table: string; column: string; pk: Record<string, string>; value: string }[] = [];
  for (const column of matched) {
    const pkPairs = column.pk.map((key, index) => `$${index + 2}::text, ${quoteIdent(key)}::text`).join(", ");
    const found = await queryRemoteRows<{ v: string; pk: Record<string, string> }>(
      `SELECT ${quoteIdent(column.column)}::text AS v, jsonb_build_object(${pkPairs}) AS pk
         FROM ${quoteIdent(column.table)} WHERE ${quoteIdent(column.column)}::text LIKE $1`,
      [like, ...column.pk]
    );
    for (const row of found) rows.push({ table: column.table, column: column.column, pk: row.pk, value: row.v });
  }
  return { prefix, target: getTargetPrefix(), rows };
}

/** The saved old/new values of every swap, newest first. */
export async function listMediaSwapBackup() {
  assertReady();
  await ensureTables();
  return queryRemoteRows<Record<string, unknown>>(
    `SELECT id, run_id, table_name, column_name, pk, old_value, new_value, created_at, restored_at, restore_note
       FROM ${BACKUP_TABLE} ORDER BY id DESC`
  );
}
