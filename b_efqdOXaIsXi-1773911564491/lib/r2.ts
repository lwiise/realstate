import { AwsClient } from "aws4fetch";

// Cloudflare R2 (S3-compatible) storage for photos and videos. Files are served to
// visitors from MEDIA_PUBLIC_URL (https://media.mdkimmobilier.com), a custom domain on the
// bucket, where bandwidth is free. Supabase Storage stays the fallback when R2 isn't
// configured.
//
// Requires: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, MEDIA_PUBLIC_URL.

/** File names are unique (timestamp + uuid) and never overwritten, so caching forever is safe. */
export const MEDIA_CACHE_CONTROL = "public, max-age=31536000, immutable";

const PRESIGNED_UPLOAD_TTL_SECONDS = 15 * 60;

function env(name: string) {
  return (process.env[name] ?? "").trim();
}

export function isR2Configured() {
  return Boolean(
    env("R2_ACCOUNT_ID") &&
      env("R2_ACCESS_KEY_ID") &&
      env("R2_SECRET_ACCESS_KEY") &&
      env("R2_BUCKET") &&
      getMediaPublicOrigin()
  );
}

/** "https://media.mdkimmobilier.com" (no trailing slash), or "" when unset/invalid. */
export function getMediaPublicOrigin() {
  try {
    const url = new URL(env("MEDIA_PUBLIC_URL"));
    return url.protocol === "https:" ? url.origin : "";
  } catch {
    return "";
  }
}

/** Public URL of an object key ("cms/2026-12-15/123-abc.jpeg"). */
export function r2PublicUrl(key: string) {
  return `${getMediaPublicOrigin()}/${encodeKey(key)}`;
}

function encodeKey(key: string) {
  return key.split("/").map(encodeURIComponent).join("/");
}

declare global {
  // eslint-disable-next-line no-var
  var __cmsR2Client: AwsClient | undefined;
}

function getClient() {
  if (!globalThis.__cmsR2Client) {
    globalThis.__cmsR2Client = new AwsClient({
      accessKeyId: env("R2_ACCESS_KEY_ID"),
      secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
      service: "s3",
      region: "auto",
    });
  }
  return globalThis.__cmsR2Client;
}

function objectEndpoint(key: string) {
  return `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com/${encodeURIComponent(env("R2_BUCKET"))}/${encodeKey(key)}`;
}

async function describeFailure(response: Response) {
  const body = await response.text().catch(() => "");
  const code = /<Code>([^<]+)<\/Code>/.exec(body)?.[1];
  return `R2 ${response.status}${code ? ` ${code}` : ""}`;
}

/**
 * A short-lived signed link the admin's browser uses to PUT a file straight into R2, so
 * large videos never pass through Netlify and the keys never leave the server. The browser
 * must send exactly the returned headers (they are part of the signature).
 */
export async function createR2PresignedUpload(key: string, contentType: string) {
  const headers = { "content-type": contentType, "cache-control": MEDIA_CACHE_CONTROL };
  const url = new URL(objectEndpoint(key));
  url.searchParams.set("X-Amz-Expires", String(PRESIGNED_UPLOAD_TTL_SECONDS));
  const signed = await getClient().sign(new Request(url, { method: "PUT", headers }), {
    aws: { signQuery: true },
  });
  return { uploadUrl: signed.url, headers };
}

/**
 * Server-side upload (used by the migration and the multipart fallback). Returns R2's ETag,
 * which for a single PUT is the MD5 of the stored bytes (lowercase hex, no quotes).
 */
export async function putR2Object(key: string, body: ArrayBuffer, contentType: string) {
  const response = await getClient().fetch(objectEndpoint(key), {
    method: "PUT",
    body,
    headers: {
      "content-type": contentType,
      "cache-control": MEDIA_CACHE_CONTROL,
      "content-length": String(body.byteLength),
    },
  });
  if (!response.ok) {
    throw new Error(await describeFailure(response));
  }
  return (response.headers.get("etag") ?? "").replace(/"/g, "").toLowerCase();
}

/** Size of a stored object in bytes, or null when it doesn't exist. */
export async function headR2Object(key: string) {
  const response = await getClient().fetch(objectEndpoint(key), { method: "HEAD" });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(await describeFailure(response));
  }
  const length = response.headers.get("content-length");
  return length === null ? null : Number(length);
}
